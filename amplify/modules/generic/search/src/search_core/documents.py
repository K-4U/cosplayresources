"""Table rows (plain dicts, already unmarshalled) -> search documents. Pronouns and social links are never searched or shown."""
from dataclasses import dataclass, field
from typing import Any, Mapping, Sequence
from urllib.parse import urlparse

from .text import excerpt_of, plain_text, snippet_of
from .visibility import SearchStatus, SearchType, status_of

# Tag id -> tag name, from the StoreTag / TipTag tables. Unknown ids are skipped.
TagNames = Mapping[str, str]
# Profile userId -> the name shown for that person (nickname, else username). A row's `owner` is the author's userId.
AuthorNames = Mapping[str, str]


@dataclass(frozen=True)
class SearchDoc:
    """What the index holds per row: the hit to show, and the text it is matched on in three weighted fields."""
    type: SearchType
    id: str
    status: SearchStatus
    title: str
    subtitle: str | None
    excerpt: str | None
    image_key: str | None
    match_title: str  # heaviest field, the only one that tolerates typos
    match_tags: str
    match_body: str
    author: str | None = None  # a tip's author, shown as "By ..."
    snippet_text: str = ''  # plain text the match snippet is cut from (the body without the host or other labels)
    # Raw facts for the row (store: priceRange, shippingTime, shipFrom; tip: skillLevel, timeRequired, budgetImpact).
    # The Lambda never formats them: the frontend labels them the way the list cards do.
    facts: Mapping[str, Any] = field(default_factory=dict)
    slug: str | None = None  # the item's name in its URL (stores, tips and news); the hit's link falls back to the id without it
    closed: bool = False  # a store a confirmed report marked as closed: hidden unless the search asks for closed stores

    def to_hit(self, score: float, words: Sequence[str] = ()) -> dict[str, Any]:
        """`words` are the normalised query words: the excerpt then becomes the passage that holds them, falling back
        to the start of the text when the match is in the title or tags."""
        return {
            'type': self.type,
            'id': self.id,
            'title': self.title,
            'subtitle': self.subtitle,
            'excerpt': snippet_of(self.snippet_text, list(words)) or self.excerpt,
            'imageKey': self.image_key,
            'status': self.status,
            'score': score,
            **({'author': self.author} if self.author else {}),
            **({'slug': self.slug} if self.slug else {}),
            **({'closed': True} if self.closed else {}),
            **self.facts,
        }


def _tag_names(ids: list[str] | None, tag_names: TagNames) -> str:
    return ' '.join(name for tag_id in ids or [] if (name := tag_names.get(tag_id)))


def _host_of(url: str | None) -> str | None:
    if not url:
        return None
    host = urlparse(url).hostname
    return host.removeprefix('www.') if host else url


def _facts(item: Mapping, *names: str) -> dict[str, Any]:
    """The named fields of a row, when they have a value (an empty list or None is no fact)."""
    return {name: item[name] for name in names if item.get(name) not in (None, '', [])}


def _materials_then_text(item: Mapping) -> str:
    """'EVA foam, Heat gun. Use contact cement.': a match in the materials list reads as a sentence, not a run-on."""
    materials = ', '.join(item.get('requiredMaterials') or [])
    return '. '.join(part for part in (materials, plain_text(item.get('content'))) if part)


def tip_doc(item: Mapping, tag_names: TagNames, authors: AuthorNames | None = None) -> SearchDoc:
    images = item.get('imageKeys') or []
    return SearchDoc(
        type='tip', id=item['id'], slug=item.get('slug'), status=status_of(item),
        title=item.get('title') or '', subtitle=None, excerpt=excerpt_of(item.get('content')),
        image_key=images[0] if images else None,
        match_title=item.get('title') or '',
        match_tags=_tag_names(item.get('tagIds'), tag_names),
        match_body=' '.join([' '.join(item.get('requiredMaterials') or []), plain_text(item.get('content'))]),
        snippet_text=_materials_then_text(item),
        author=(authors or {}).get(item.get('owner') or ''),
        facts=_facts(item, 'skillLevel', 'timeRequired', 'budgetImpact', 'readingMinutes'),
    )


def store_doc(item: Mapping, tag_names: TagNames, cities: Sequence[str] = ()) -> SearchDoc:
    """`cities`: the distinct cities of the store's approved branches. They are matched on (not shown as a fact); a store
    without a website gets the first city (alphabetical) as its byline."""
    host = _host_of(item.get('url'))
    cities = sorted(set(cities))
    return SearchDoc(
        type='store', id=item['id'], slug=item.get('slug'), status=status_of(item),
        title=item.get('name') or host or '', subtitle=host or (cities[0] if cities else None), excerpt=excerpt_of(item.get('description')),
        image_key=item.get('faviconUrl'),  # the favicon, never the page preview: a small mark reads better in a row
        match_title=item.get('name') or '',
        match_tags=_tag_names(item.get('tagIds'), tag_names),
        match_body=' '.join([host or '', *cities, plain_text(item.get('description'))]),
        snippet_text=plain_text(item.get('description')),
        facts=_facts(item, 'priceRange', 'shippingTime', 'shipFrom'),
        closed=bool(item.get('closedAt')),
    )


def author_name(item: Mapping) -> str | None:
    """The name shown for a profile: the nickname, else the username."""
    return (item.get('nickname') or '').strip() or (item.get('username') or '').strip() or None


def profile_doc(item: Mapping) -> SearchDoc:
    """Profiles are public and have no published/deleted flag. Title is the nickname (falling back to the username)."""
    nickname = (item.get('nickname') or '').strip() or None
    username = (item.get('username') or '').strip() or None
    return SearchDoc(
        type='profile', id=item['userId'], status='live',
        title=nickname or username or '',
        subtitle=username if nickname and username and nickname != username else None,
        excerpt=excerpt_of(item.get('bio')), image_key=item.get('profilePic'),
        match_title=' '.join(part for part in (username, nickname) if part),
        match_tags='', match_body=plain_text(item.get('bio')), snippet_text=plain_text(item.get('bio')),
    )


def news_doc(item: Mapping) -> SearchDoc:
    return SearchDoc(
        type='news', id=item['id'], slug=item.get('slug'), status=status_of(item),
        title=item.get('title') or '', subtitle=None,
        excerpt=excerpt_of(item.get('summary')) or excerpt_of(item.get('content')), image_key=None,
        match_title=item.get('title') or '', match_tags='',
        match_body=' '.join([plain_text(item.get('summary')), plain_text(item.get('content'))]),
        snippet_text=' '.join([plain_text(item.get('summary')), plain_text(item.get('content'))]).strip(),
    )
