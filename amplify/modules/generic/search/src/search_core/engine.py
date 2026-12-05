"""The tantivy index and the ranked, grouped, capped result. In memory, rebuilt by the Lambda when its cache expires."""
import re
from typing import Any, Sequence

import tantivy

from .documents import SearchDoc
from .text import allowed_typos, normalize, tokenize
from .visibility import SEARCH_TYPES, Caller, can_search_source, is_staff

# Where a word was found: heavier fields rank higher. Only the title tolerates typos (a typo in body text is noise).
FIELD_WEIGHTS = {'match_title': 3.0, 'match_tags': 2.0, 'match_body': 1.0}
# How a word matched: exact > prefix > middle of a word > typo. Added up per field, then multiplied by the field weight.
EXACT, PREFIX, INFIX, TYPO = 3.0, 2.0, 1.0, 1.5
MIN_INFIX_LENGTH = 3  # "oam" finds "foam", but one or two letters inside a word are noise

_STATUS_ORDER = {'live': 0, 'unpublished': 1, 'deleted': 2}


def _build_schema() -> tantivy.Schema:
    builder = tantivy.SchemaBuilder()
    for field in FIELD_WEIGHTS:
        builder.add_text_field(field, stored=False)
    builder.add_text_field('type', stored=False, tokenizer_name='raw')
    builder.add_text_field('status', stored=False, tokenizer_name='raw')
    builder.add_text_field('closed', stored=False, tokenizer_name='raw')
    builder.add_text_field('key', stored=True, tokenizer_name='raw')  # "type:id", maps a hit back to its document
    return builder.build()


class SearchIndex:
    def __init__(self, docs: Sequence[SearchDoc]):
        self._schema = _build_schema()
        self._docs = {f'{doc.type}:{doc.id}': doc for doc in docs}
        index = tantivy.Index(self._schema)
        writer = index.writer(heap_size=30_000_000, num_threads=1)
        for key, doc in self._docs.items():
            writer.add_document(tantivy.Document(
                match_title=normalize(doc.match_title), match_tags=normalize(doc.match_tags),
                match_body=normalize(doc.match_body), type=doc.type, status=doc.status, closed='yes' if doc.closed else 'no', key=key,
            ))
        writer.commit()
        index.reload()
        self._searcher = index.searcher()

    # -- query building ---------------------------------------------------------------------------------------------

    def _boost(self, query: tantivy.Query, boost: float) -> tantivy.Query:
        return tantivy.Query.boost_query(query, boost)

    def _field_query(self, field: str, word: str) -> tantivy.Query:
        schema = self._schema
        clauses = [
            (tantivy.Occur.Should, self._boost(tantivy.Query.term_query(schema, field, word), EXACT)),
            (tantivy.Occur.Should, self._boost(
                tantivy.Query.fuzzy_term_query(schema, field, word, distance=0, prefix=True), PREFIX)),
        ]
        if len(word) >= MIN_INFIX_LENGTH:
            clauses.append((tantivy.Occur.Should, self._boost(
                tantivy.Query.regex_query(schema, field, f'.*{re.escape(word)}.*'), INFIX)))
        typos = allowed_typos(len(word))
        if field == 'match_title' and typos:
            clauses.append((tantivy.Occur.Should, self._boost(tantivy.Query.fuzzy_term_query(
                schema, field, word, distance=typos, transposition_cost_one=True, prefix=True), TYPO)))
        return self._boost(tantivy.Query.boolean_query(clauses), FIELD_WEIGHTS[field])

    def _word_query(self, word: str) -> tantivy.Query:
        return tantivy.Query.boolean_query(
            [(tantivy.Occur.Should, self._field_query(field, word)) for field in FIELD_WEIGHTS])

    def _type_query(self, words: list[str], search_type: str, staff: bool, include_closed: bool) -> tantivy.Query:
        must = [(tantivy.Occur.Must, self._word_query(word)) for word in words]
        must.append((tantivy.Occur.Must, tantivy.Query.term_query(self._schema, 'type', search_type)))
        if not staff:
            must.append((tantivy.Occur.Must, tantivy.Query.term_query(self._schema, 'status', 'live')))
        if not include_closed:
            # A closed store stays public (by link, in My stores) but is left out of results unless they ask for it.
            must.append((tantivy.Occur.MustNot, tantivy.Query.term_query(self._schema, 'closed', 'yes')))
        return tantivy.Query.boolean_query(must)

    # -- search -----------------------------------------------------------------------------------------------------

    def search(self, raw_query: str, caller: Caller, per_type_limit: int, include_closed: bool = False) -> dict[str, Any]:
        """Query + caller -> one group per type the caller may search, ranked per type (scores are not comparable
        across types) and capped at `per_type_limit`. `total` still counts every match so the UI can show "20+"."""
        query = raw_query.strip()
        words = tokenize(query)
        staff = is_staff(caller)

        groups = []
        for search_type in SEARCH_TYPES:
            if not can_search_source(search_type, caller):
                continue
            hits: list[dict[str, Any]] = []
            total = 0
            if words and per_type_limit > 0:
                result = self._searcher.search(
                    self._type_query(words, search_type, staff, include_closed), limit=per_type_limit, count=True)
                total = result.count
                for score, address in result.hits:
                    doc = self._docs[self._searcher.doc(address)['key'][0]]
                    hits.append(doc.to_hit(round(score, 3), words))
                hits.sort(key=lambda hit: (-hit['score'], _STATUS_ORDER[hit['status']], hit['title'].casefold(), hit['id']))
            groups.append({'type': search_type, 'total': total, 'capped': total > per_type_limit, 'hits': hits})
        return {'query': query, 'groups': groups}
