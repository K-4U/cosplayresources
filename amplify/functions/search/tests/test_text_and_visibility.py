import pytest

from search_core import visibility
from search_core.text import allowed_typos, excerpt_of, normalize, plain_text, tokenize
from search_core.visibility import Caller, can_search_source, can_see, status_of, tier_of
from conftest import ADMIN, GUEST, MEMBER, MODERATOR


def test_normalises_accents_and_case_and_tokenises_on_non_letters():
    assert normalize('Café CRÈME') == 'cafe creme'
    assert tokenize('EVA-foam, 6mm (black)! snake_case') == ['eva', 'foam', '6mm', 'black', 'snake', 'case']


def test_typo_allowance_grows_with_word_length():
    assert [allowed_typos(n) for n in (3, 4, 7, 8, 12)] == [0, 1, 1, 2, 2]


def test_strips_markdown_and_cuts_snippets_at_a_word():
    assert plain_text('## Title\n\nSome **bold** and a [link](https://x.test) ![alt](a.png)') == 'Title Some bold and a link alt'
    assert excerpt_of(None) is None and excerpt_of('   ') is None
    long = excerpt_of('word ' * 100, 40)
    assert long.endswith('…') and len(long) <= 41


def test_status_only_an_explicit_published_true_is_live_and_deleted_wins():
    assert status_of({'published': True}) == 'live'
    assert status_of({'published': False}) == 'unpublished'
    assert status_of({'published': None}) == 'unpublished'
    assert status_of({}) == 'unpublished'
    assert status_of({'published': True, 'deletedAt': '2026-12-01T00:00:00Z'}) == 'deleted'


def test_caller_from_appsync_identity():
    assert Caller.from_identity(None).sub is None
    cognito = Caller.from_identity({'sub': 'abc', 'groups': ['Moderator']})
    assert (cognito.sub, cognito.groups) == ('abc', ('Moderator',))
    claims = Caller.from_identity({'claims': {'sub': 'xyz', 'cognito:groups': ['Admin', 5]}})
    assert (claims.sub, claims.groups) == ('xyz', ('Admin',))


def test_tiers():
    assert [tier_of(c) for c in (GUEST, MEMBER, MODERATOR, ADMIN)] == ['guest', 'member', 'staff', 'staff']
    assert tier_of(Caller(sub='x', groups=['Beta'])) == 'member'  # an unrelated group is still just a member


def test_live_rows_for_everyone_the_rest_for_staff_only():
    for caller in (GUEST, MEMBER, MODERATOR, ADMIN):
        assert can_see('tip', 'live', caller)
    for caller in (GUEST, MEMBER):
        assert not can_see('tip', 'unpublished', caller) and not can_see('store', 'deleted', caller)
    for caller in (MODERATOR, ADMIN):
        assert can_see('tip', 'unpublished', caller) and can_see('store', 'deleted', caller)


def test_group_gated_source_admits_its_group_and_admin_but_not_moderator(monkeypatch):
    monkeypatch.setitem(visibility.SOURCE_GROUPS, 'news', ['Beta'])
    assert can_search_source('news', Caller(sub='x', groups=['Beta']))
    assert can_search_source('news', ADMIN)
    assert not can_search_source('news', MODERATOR)
    assert not can_search_source('news', MEMBER) and not can_search_source('news', GUEST)
    assert not can_see('news', 'live', MEMBER) and can_see('tip', 'live', MEMBER)
