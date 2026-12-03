import pytest

from search_core.limits import LIMITS, RATE_LIMITED, SearchError
from search_core.ratelimit import DynamoCounter, RateLimiter
from conftest import GUEST, MEMBER, MODERATOR


class FakeCounter:
    def __init__(self):
        self.counts = {}
        self.calls = []

    def increment(self, key, expires_at):
        self.calls.append((key, expires_at))
        self.counts[key] = self.counts.get(key, 0) + 1
        return self.counts[key]


class Clock:
    def __init__(self, now):
        self.now = now

    def __call__(self):
        return self.now


def test_guests_get_their_budget_then_rate_limited_with_a_retry_after():
    clock = Clock(6000 + 10)  # 10 s into a window
    limiter = RateLimiter(FakeCounter(), clock)
    for _ in range(LIMITS['guest'].per_minute):
        limiter.check(GUEST, 'ip#203.0.113.7')
    with pytest.raises(SearchError) as error:
        limiter.check(GUEST, 'ip#203.0.113.7')
    assert error.value.code == RATE_LIMITED and error.value.retry_after == 50


def test_members_have_a_bigger_budget_and_staff_count_like_members():
    for caller in (MEMBER, MODERATOR):
        limiter = RateLimiter(FakeCounter(), Clock(6000))
        for _ in range(LIMITS['member'].per_minute):
            limiter.check(caller, 'user#x')
        with pytest.raises(SearchError):
            limiter.check(caller, 'user#x')


def test_counters_are_per_key_so_one_visitor_cannot_use_up_another_ones_budget():
    limiter = RateLimiter(FakeCounter(), Clock(6000))
    for _ in range(LIMITS['guest'].per_minute):
        limiter.check(GUEST, 'ip#1.1.1.1')
    limiter.check(GUEST, 'ip#2.2.2.2')  # does not raise


def test_a_new_minute_starts_a_fresh_count():
    clock = Clock(6000)
    limiter = RateLimiter(FakeCounter(), clock)
    for _ in range(LIMITS['guest'].per_minute):
        limiter.check(GUEST, 'ip#1.1.1.1')
    clock.now = 6060
    limiter.check(GUEST, 'ip#1.1.1.1')


def test_retry_after_is_at_least_one_second():
    clock = Clock(6059.9)
    limiter = RateLimiter(FakeCounter(), clock)
    for _ in range(LIMITS['guest'].per_minute):
        limiter.check(GUEST, 'k')
    with pytest.raises(SearchError) as error:
        limiter.check(GUEST, 'k')
    assert error.value.retry_after == 1


def test_rows_expire_one_window_after_their_own_window_ends():
    counter = FakeCounter()
    RateLimiter(counter, Clock(6010)).check(GUEST, 'ip#1.1.1.1')
    assert counter.calls == [('search#ip#1.1.1.1#100', 6060 + 60)]


def test_a_broken_counter_fails_open_but_is_reported():
    class Broken:
        def increment(self, key, expires_at):
            raise RuntimeError('dynamodb down')

    seen = []
    RateLimiter(Broken(), Clock(6000), on_error=seen.append).check(GUEST, 'ip#1.1.1.1')
    assert [str(error) for error in seen] == ['dynamodb down']


def test_dynamo_counter_issues_one_atomic_add_and_returns_the_new_count():
    class Client:
        def update_item(self, **kwargs):
            self.kwargs = kwargs
            return {'Attributes': {'count': {'N': '3'}}}

    client = Client()
    assert DynamoCounter('SearchRateLimit', client).increment('search#ip#1.1.1.1#100', 6120) == 3
    assert client.kwargs['TableName'] == 'SearchRateLimit'
    assert client.kwargs['Key'] == {'pk': {'S': 'search#ip#1.1.1.1#100'}}
    assert client.kwargs['UpdateExpression'] == 'ADD #count :one SET expiresAt = :expires'
    assert client.kwargs['ExpressionAttributeValues'][':expires'] == {'N': '6120'}
    assert client.kwargs['ReturnValues'] == 'UPDATED_NEW'
