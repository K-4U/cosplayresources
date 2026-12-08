import pytest

from search_core import visibility
from search_core.engine import SearchIndex
from search_core.visibility import Caller
from conftest import ADMIN, GUEST, MEMBER, MODERATOR, TAGS, news_doc, profile_doc, store_doc, tip_doc

CORPUS = [
    ('A', 'EVA foam basics'), ('B', 'Foam armour guide'), ('C', 'Homeowner insurance for props'),
    ('D', 'Homeowners association cosplay'), ('E', 'Cosplayer meetup'), ('F', 'Worldbuilding wigs'),
    ('G', 'Wig styling tutorial'), ('H', 'Armor versus armour spelling'), ('I', 'Heat gun safety'),
    ('J', 'Photography at conventions'), ('K', 'Pruiken stylen'), ('L', 'Café Noir props'),
    ('M', 'Sewing patterns for beginners'), ('N', 'Foamed latex masks'),
]


@pytest.fixture(scope='module')
def titles():
    return SearchIndex([tip_doc({'id': letter, 'title': title, 'published': True}, TAGS) for letter, title in CORPUS])


def ids(index, query, caller=GUEST, limit=50, search_type='tip'):
    group = next(g for g in index.search(query, caller, limit)['groups'] if g['type'] == search_type)
    return ''.join(sorted(hit['id'] for hit in group['hits']))


@pytest.mark.parametrize('query, expected', [
    ('foam', 'ABN'),            # exact + prefix ("Foamed")
    ('oam', 'ABN'),             # middle of a word
    ('meow', 'CD'),             # middle of "homeowner"
    ('owner', 'CD'),
    ('faom', 'ABN'),            # swapped letters count as ONE edit
    ('foamm', 'ABN'),           # extra letter
    ('wolrd', 'F'),             # typo while typing the start of "worldbuilding"
    ('armor', 'BH'),            # spelling variant of "armour"
    ('homeowners', 'CD'),       # longer than the word in the title
    ('cosplay', 'DE'),          # prefix
    ('styl', 'GK'),
    ('wi', 'FG'),               # two letters: prefix only, no middle-of-word noise ("Sewing")
    ('fom', ''),                # three letters: no typo allowance
    ('zzzzqq', ''),
    ('', ''),
    ('   ', ''),
    ('!!!', ''),
])
def test_matching(titles, query, expected):
    assert ids(titles, query) == expected


def test_accents_do_not_matter_in_either_direction(titles):
    assert 'L' in ids(titles, 'cafe') and 'L' in ids(titles, 'CAFÉ')


def test_every_word_has_to_match(titles):
    assert ids(titles, 'eva foam') == 'A'
    assert ids(titles, 'eva unicorn') == ''


def test_typos_are_only_tolerated_in_the_title():
    index = SearchIndex([tip_doc({'id': 'x', 'title': 'Guide', 'content': 'worldbuilding basics', 'published': True}, TAGS)])
    assert ids(index, 'wolrd') == ''          # typo in body text: noise, not a hit
    assert ids(index, 'orldbui') == 'x'       # but the exact middle of a body word is found


def test_groups_come_in_a_fixed_order_including_empty_ones(titles):
    result = titles.search('zzzz', GUEST, 20)
    assert [g['type'] for g in result['groups']] == ['tip', 'store', 'profile', 'news']
    assert all(g['total'] == 0 and g['hits'] == [] and g['capped'] is False for g in result['groups'])


DOCS = [
    tip_doc({'id': 'tip-live', 'title': 'EVA foam basics', 'content': 'cutting and sanding', 'published': True}, TAGS),
    tip_doc({'id': 'tip-body', 'title': 'Armour guide', 'content': 'You can use eva foam here', 'published': True}, TAGS),
    tip_doc({'id': 'tip-draft', 'title': 'EVA foam secrets', 'content': 'x', 'published': False}, TAGS),
    tip_doc({'id': 'tip-gone', 'title': 'EVA foam old', 'content': 'x', 'published': True, 'deletedAt': '2026-11-01T00:00:00Z'}, TAGS),
    store_doc({'id': 'store-live', 'name': 'Foam Palace', 'url': 'https://foam.example', 'published': True}, TAGS),
    profile_doc({'userId': 'u1', 'username': 'foamfan'}),
    news_doc({'id': 'news-draft', 'title': 'Foam news', 'published': False}),
]


@pytest.fixture(scope='module')
def mixed():
    return SearchIndex(DOCS)


def group(result, search_type):
    return next(g for g in result['groups'] if g['type'] == search_type)


@pytest.mark.parametrize('caller', [GUEST, MEMBER])
def test_guests_and_members_see_live_rows_only(mixed, caller):
    result = mixed.search('foam', caller, 20)
    assert sorted(h['id'] for h in group(result, 'tip')['hits']) == ['tip-body', 'tip-live']
    assert group(result, 'news')['total'] == 0


def test_staff_also_see_unpublished_and_deleted_rows_with_their_status(mixed):
    result = mixed.search('foam', MODERATOR, 20)
    statuses = {h['id']: h['status'] for h in group(result, 'tip')['hits']}
    assert statuses == {'tip-live': 'live', 'tip-body': 'live', 'tip-draft': 'unpublished', 'tip-gone': 'deleted'}
    assert group(result, 'news')['hits'][0]['status'] == 'unpublished'


def test_a_title_match_ranks_above_a_body_match(mixed):
    hits = group(mixed.search('eva foam', GUEST, 20), 'tip')['hits']
    assert [h['id'] for h in hits] == ['tip-live', 'tip-body']
    assert hits[0]['score'] > hits[1]['score']


def test_score_ties_break_by_status_then_title_so_order_is_stable():
    index = SearchIndex([
        tip_doc({'id': 'b', 'title': 'Foam B', 'published': True}, TAGS),
        tip_doc({'id': 'a', 'title': 'Foam A', 'published': True}, TAGS),
        tip_doc({'id': 'c', 'title': 'Foam C', 'published': False}, TAGS),
    ])
    assert [h['id'] for h in group(index.search('foam', MODERATOR, 20), 'tip')['hits']] == ['a', 'b', 'c']


def test_hits_are_capped_per_type_but_the_total_stays_real():
    many = SearchIndex([tip_doc({'id': f't{i}', 'title': f'Foam {i}', 'published': True}, TAGS) for i in range(30)])
    capped = group(many.search('foam', GUEST, 20), 'tip')
    assert (len(capped['hits']), capped['total'], capped['capped']) == (20, 30, True)
    exact = SearchIndex([tip_doc({'id': f't{i}', 'title': f'Foam {i}', 'published': True}, TAGS) for i in range(20)])
    assert group(exact.search('foam', GUEST, 20), 'tip')['capped'] is False


def test_a_hit_carries_what_the_row_needs(mixed):
    hit = group(mixed.search('palace', GUEST, 20), 'store')['hits'][0]
    assert (hit['type'], hit['id'], hit['title'], hit['subtitle'], hit['status']) == ('store', 'store-live', 'Foam Palace', 'foam.example', 'live')
    assert set(hit) == {'type', 'id', 'title', 'subtitle', 'excerpt', 'imageKey', 'status', 'score'}


def test_a_hit_carries_the_slug_of_its_row():
    index = SearchIndex([tip_doc({'id': 'x', 'title': 'Guide', 'slug': 'guide', 'published': True}, TAGS)])
    assert group(index.search('guide', GUEST, 20), 'tip')['hits'][0]['slug'] == 'guide'


def test_the_reported_query_is_trimmed(mixed):
    assert mixed.search('  foam  ', GUEST, 20)['query'] == 'foam'


def test_a_group_gated_source_disappears_for_callers_outside_the_group(mixed, monkeypatch):
    monkeypatch.setitem(visibility.SOURCE_GROUPS, 'news', ['Beta'])
    assert [g['type'] for g in mixed.search('foam', MEMBER, 20)['groups']] == ['tip', 'store', 'profile']
    assert 'news' in [g['type'] for g in mixed.search('foam', Caller(sub='b', groups=['Beta']), 20)['groups']]
    assert 'news' in [g['type'] for g in mixed.search('foam', ADMIN, 20)['groups']]


def test_a_hit_shows_the_passage_with_the_match_and_the_facts_of_the_row():
    docs = SearchIndex([
        tip_doc({'id': 'a', 'title': 'Armour', 'content': 'filler ' * 50 + 'seal with contact cement' + ' filler' * 50,
                 'skillLevel': 3, 'timeRequired': 'long', 'readingMinutes': 2, 'published': True}, TAGS),
    ])
    hit = group(docs.search('cement', GUEST, 20), 'tip')['hits'][0]
    assert 'contact cement' in hit['excerpt'] and hit['excerpt'].startswith('…')
    assert (hit['skillLevel'], hit['timeRequired'], hit['readingMinutes']) == (3, 'long', 2) and 'budgetImpact' not in hit


def test_a_closed_store_is_left_out_unless_the_search_asks_for_closed_stores():
    index = SearchIndex([
        store_doc({'id': 'open', 'name': 'Foam Depot', 'published': True}, TAGS),
        store_doc({'id': 'shut', 'name': 'Foam Corner', 'published': True, 'closedAt': '2026-12-04T10:00:00.000Z'}, TAGS),
    ])

    def store_ids(caller, include_closed):
        result = index.search('foam', caller, 50, include_closed)
        return sorted(hit['id'] for hit in next(g for g in result['groups'] if g['type'] == 'store')['hits'])

    for caller in (GUEST, MEMBER, MODERATOR, ADMIN):  # staff leave closed stores out too, unless they ask
        assert store_ids(caller, False) == ['open']
        assert store_ids(caller, True) == ['open', 'shut']
    assert store_ids(GUEST, False) == ['open']  # the default of the argument is "without"
    hits = next(g for g in index.search('foam', GUEST, 50, True)['groups'] if g['type'] == 'store')['hits']
    assert {hit['id']: hit.get('closed') for hit in hits} == {'open': None, 'shut': True}
