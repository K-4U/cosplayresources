import pytest

from search_core.cache import RETRY_AFTER_FAILURE_SECONDS, IndexCache
from search_core.http_event import parse_request
from search_core.limits import QUERY_TOO_LONG, QUERY_TOO_SHORT, RATE_LIMITED
from search_core.ratelimit import RateLimiter
from search_core.report import report_error
from search_core.service import handle_search
from search_core.source import load_index, scan_table, unmarshal
from conftest import GUEST, TAGS, tip_doc
from search_core.engine import SearchIndex


def test_unmarshal_reads_every_attribute_type_the_tables_use():
    assert unmarshal({'S': 'x'}) == 'x'
    assert (unmarshal({'N': '3'}), unmarshal({'N': '2.5'})) == (3, 2.5)
    assert unmarshal({'BOOL': True}) is True and unmarshal({'NULL': True}) is None
    assert unmarshal({'L': [{'S': 'a'}, {'S': 'b'}]}) == ['a', 'b']
    assert unmarshal({'M': {'k': {'N': '1'}}}) == {'k': 1}
    with pytest.raises(ValueError):
        unmarshal({'B': b'x'})


class FakeDynamo:
    """Two pages for table 'big', one for the rest."""
    def __init__(self):
        self.scans = []

    def scan(self, TableName, ExclusiveStartKey=None):
        self.scans.append((TableName, ExclusiveStartKey))
        if TableName == 'big' and ExclusiveStartKey is None:
            return {'Items': [{'id': {'S': '1'}}], 'LastEvaluatedKey': {'id': {'S': '1'}}}
        if TableName == 'big':
            return {'Items': [{'id': {'S': '2'}}]}
        return {'Items': []}


def test_scan_table_follows_the_pagination():
    client = FakeDynamo()
    assert [row['id'] for row in scan_table(client, 'big')] == ['1', '2']
    assert client.scans == [('big', None), ('big', {'id': {'S': '1'}})]


ROWS = {
    't-tip': [{'id': 'a', 'title': 'EVA foam basics', 'tagIds': ['tt1'], 'owner': 'u', 'published': True}, {'title': 'no id: skipped'}],
    't-store': [{'id': 's', 'name': 'Foam Palace', 'tagIds': ['st1'], 'published': True}],
    't-news': [{'id': 'n', 'title': 'Foam news', 'published': True}],
    't-profile': [{'userId': 'u', 'username': 'foamfan'}],
    't-tiptag': [{'id': 'tt1', 'name': 'Painting'}],
    't-storetag': [{'id': 'st1', 'name': 'Wigs'}],
}
TABLES = {'tip': 't-tip', 'store': 't-store', 'news': 't-news', 'profile': 't-profile', 'tipTag': 't-tiptag', 'storeTag': 't-storetag'}


def test_load_index_builds_every_type_and_resolves_tag_names_per_type():
    index = load_index(lambda table: ROWS[table], TABLES)
    result = index.search('foam', GUEST, 20)
    assert {g['type']: g['total'] for g in result['groups']} == {'tip': 1, 'store': 1, 'profile': 1, 'news': 1}
    assert index.search('painting', GUEST, 20)['groups'][0]['total'] == 1   # tip tag
    assert index.search('wigs', GUEST, 20)['groups'][1]['total'] == 1       # store tag
    assert index.search('painting', GUEST, 20)['groups'][1]['total'] == 0   # a tip tag does not leak onto stores
    assert index.search('foam', GUEST, 20)['groups'][0]['hits'][0]['author'] == 'foamfan'  # the owner's profile names the author


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


def test_the_index_is_built_once_and_rebuilt_after_the_ttl():
    clock, loads = Clock(), []
    cache = IndexCache(lambda: loads.append(1) or SearchIndex([]), ttl=60, now=clock)
    first = cache.get()
    assert cache.get() is first and len(loads) == 1
    clock.now += 59
    assert cache.get() is first and len(loads) == 1
    clock.now += 1
    assert cache.get() is not first and len(loads) == 2


def test_a_failing_rebuild_keeps_the_old_index_reports_and_retries_soon():
    clock, errors, fail = Clock(), [], []

    def load():
        if fail:
            raise RuntimeError('scan failed')
        return SearchIndex([])

    cache = IndexCache(load, ttl=60, now=clock, on_error=errors.append)
    old = cache.get()
    fail.append(1)
    clock.now += 61
    assert cache.get() is old and len(errors) == 1
    clock.now += 1
    assert cache.get() is old and len(errors) == 1          # not retried on every call
    clock.now += RETRY_AFTER_FAILURE_SECONDS
    fail.clear()
    assert cache.get() is not old                           # recovered


def test_a_cold_container_with_a_failing_load_raises():
    cache = IndexCache(lambda: (_ for _ in ()).throw(RuntimeError('no tables')), now=Clock())
    with pytest.raises(RuntimeError):
        cache.get()


class Counter:
    def __init__(self):
        self.count = 0

    def increment(self, key, expires_at):
        self.count += 1
        return self.count


def event(query, claims=None, source_ip='203.0.113.7'):
    """An HTTP API (payload 2.0) event; `claims` are only there on the member route (JWT authorizer)."""
    context = {'http': {'sourceIp': source_ip}}
    if claims:
        context['authorizer'] = {'jwt': {'claims': claims}}
    return {'queryStringParameters': {'query': query}, 'requestContext': context}


def search(query, get_index, limiter, claims=None, source_ip='203.0.113.7'):
    return handle_search(parse_request(event(query, claims, source_ip)), get_index, limiter)


@pytest.fixture
def index():
    return SearchIndex([tip_doc({'id': 'a', 'title': 'EVA foam basics', 'published': True}, TAGS),
                        tip_doc({'id': 'b', 'title': 'Foam draft', 'published': False}, TAGS)])


def test_a_search_returns_the_groups_plus_empty_error_fields(index):
    limiter = RateLimiter(Counter(), lambda: 6000)
    response = search('foam', lambda: index, limiter)
    assert response['error'] is None and response['retryAfter'] is None and response['query'] == 'foam'
    assert [h['id'] for h in response['groups'][0]['hits']] == ['a']             # guest: live rows only


def test_staff_identity_comes_from_the_jwt_claims(index):
    limiter = RateLimiter(Counter(), lambda: 6000)
    response = search('foam', lambda: index, limiter, {'sub': 'm', 'cognito:groups': '[Moderator]'})
    assert sorted(h['id'] for h in response['groups'][0]['hits']) == ['a', 'b']


def test_refusals_are_returned_not_thrown_and_never_touch_the_index_or_counter(index):
    counter = Counter()

    def must_not_load():
        raise AssertionError('index must not be built for a refused query')

    limiter = RateLimiter(counter, lambda: 6000)
    short = search('ab', must_not_load, limiter)
    long = search('x' * 61, must_not_load, limiter)
    assert (short['error'], long['error']) == (QUERY_TOO_SHORT, QUERY_TOO_LONG)
    assert short['groups'] == [] and counter.count == 0
    assert len(long['query']) == 61 and search('y' * 500, must_not_load, limiter)['query'] == 'y' * 200


def test_the_sixth_guest_search_in_a_minute_is_rate_limited_with_retry_after(index):
    limiter = RateLimiter(Counter(), lambda: 6010)
    for _ in range(5):
        assert search('foam', lambda: index, limiter)['error'] is None
    refused = search('foam', lambda: index, limiter)
    assert refused['error'] == RATE_LIMITED and refused['retryAfter'] == 50 and refused['groups'] == []


def test_a_missing_event_shape_is_treated_as_an_empty_guest_query(index):
    assert handle_search(parse_request({}), lambda: index, RateLimiter(Counter(), lambda: 0))['error'] == QUERY_TOO_SHORT


def test_claims_in_the_query_string_or_headers_never_make_a_staff_caller(index):
    forged = {'queryStringParameters': {'query': 'foam', 'sub': 'm', 'groups': 'Moderator'},
              'headers': {'x-forwarded-for': '6.6.6.6', 'authorization': 'Bearer x'},
              'requestContext': {'http': {'sourceIp': '203.0.113.7'}}}
    request = parse_request(forged)
    assert request.caller.sub is None and request.source_ip == '203.0.113.7'
    response = handle_search(request, lambda: index, RateLimiter(Counter(), lambda: 6000))
    assert [h['id'] for h in response['groups'][0]['hits']] == ['a']


def test_every_guest_behind_one_ip_shares_a_budget_and_members_count_per_user(index):
    counter = {}

    class Keyed:
        def increment(self, key, expires_at):
            counter[key] = counter.get(key, 0) + 1
            return counter[key]

    limiter = RateLimiter(Keyed(), lambda: 6000)
    search('foam', lambda: index, limiter, source_ip='203.0.113.7')
    search('foam', lambda: index, limiter, source_ip='203.0.113.7')
    search('foam', lambda: index, limiter, {'sub': 'user-1'}, source_ip='203.0.113.7')
    assert counter == {'search#ip#203.0.113.7#100': 2, 'search#user#user-1#100': 1}


def test_report_error_writes_one_scrubbed_json_line(capsys):
    import json
    try:
        raise ValueError('boom')
    except ValueError as error:
        report_error(error, {'handler': 'search', 'token': 'secret-value', 'nested': {'Password': 'x', 'ok': 1}})
    line = json.loads(capsys.readouterr().err)
    assert line['event'] == 'handled_error' and line['handler'] == 'search'
    assert line['token'] == '[Filtered]' and line['nested'] == {'Password': '[Filtered]', 'ok': 1}
    assert line['error']['name'] == 'ValueError' and 'boom' in line['error']['message'] and 'Traceback' in line['error']['stack']
