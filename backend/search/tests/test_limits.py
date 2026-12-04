import pytest

from search_core.limits import (
    LIMITS, QUERY_TOO_LONG, QUERY_TOO_SHORT, UNKNOWN_IP, SearchError, client_ip, guard_query, limiter_key, limits_for,
)
from conftest import ADMIN, GUEST, MEMBER, MODERATOR


def refused(query, caller):
    with pytest.raises(SearchError) as error:
        guard_query(query, caller)
    return error.value.code


def test_guests_need_three_characters_members_two():
    assert refused('ab', GUEST) == QUERY_TOO_SHORT
    assert guard_query('abc', GUEST) == 'abc'
    assert refused('a', MEMBER) == QUERY_TOO_SHORT
    assert guard_query('ab', MEMBER) == 'ab'


def test_the_query_is_trimmed_before_counting_and_missing_counts_as_empty():
    assert refused('  a  ', MEMBER) == QUERY_TOO_SHORT
    assert refused(None, GUEST) == QUERY_TOO_SHORT
    assert guard_query('  foam  ', GUEST) == 'foam'


def test_maximum_length_differs_per_tier():
    assert guard_query('x' * 60, GUEST) and refused('x' * 61, GUEST) == QUERY_TOO_LONG
    assert guard_query('x' * 100, MEMBER) and refused('x' * 101, MEMBER) == QUERY_TOO_LONG


def test_staff_search_with_member_limits_and_guests_are_the_strictest():
    assert limits_for(MODERATOR) is limits_for(ADMIN) is limits_for(MEMBER) is LIMITS['member']
    assert limits_for(GUEST) is LIMITS['guest']
    assert LIMITS['guest'].per_minute < LIMITS['member'].per_minute
    assert LIMITS['guest'].per_type_limit < LIMITS['member'].per_type_limit


@pytest.mark.parametrize('source_ip, expected', [
    ('203.0.113.7', '203.0.113.7'),
    (' 203.0.113.7 ', '203.0.113.7'),    # whitespace
])
def test_client_ip_is_the_source_ip_api_gateway_saw(source_ip, expected):
    assert client_ip(source_ip) == expected


@pytest.mark.parametrize('source_ip', [None, '', 'not-an-ip', "'; drop table", '203.0.113.7, 10.0.0.1'])
def test_anything_unexpected_shares_one_unknown_bucket(source_ip):
    assert client_ip(source_ip) == UNKNOWN_IP


def test_ipv6_is_counted_per_64_block():
    one = client_ip('2001:db8:abcd:12:1:2:3:4')
    other = client_ip('2001:db8:abcd:12:ffff:eeee:dddd:cccc')
    assert one == other == '2001:db8:abcd:12::/64'
    assert client_ip('2001:db8:abcd:13::1') != one


def test_limiter_key_is_the_user_when_signed_in_otherwise_the_ip():
    assert limiter_key(MEMBER, '203.0.113.7') == 'user#user-1'
    assert limiter_key(GUEST, '203.0.113.7') == 'ip#203.0.113.7'
    assert limiter_key(GUEST, None) == 'ip#unknown'
