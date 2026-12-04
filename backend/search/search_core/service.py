"""One search call, from the request to the response. No AWS in here: the index, limiter and clock are passed in."""
from typing import Any, Callable

from .engine import SearchIndex
from .http_event import SearchRequest
from .limits import SearchError, guard_query, limiter_key, limits_for
from .ratelimit import RateLimiter

ECHO_MAX = 200  # a refused query is echoed back (trimmed, cut) so the client can show what was refused


def handle_search(request: SearchRequest, get_index: Callable[[], SearchIndex], limiter: RateLimiter) -> dict[str, Any]:
    """Expected refusals (too short, too long, rate limited) are RETURNED as `error` (+ `retryAfter`), not thrown:
    they are the normal outcome of bad input, not failures, and the client must not toast them."""
    caller = request.caller
    raw = request.query.strip()
    try:
        query = guard_query(raw, caller)
        limiter.check(caller, limiter_key(caller, request.source_ip))
    except SearchError as refusal:
        return {'query': raw[:ECHO_MAX], 'groups': [], 'error': refusal.code, 'retryAfter': refusal.retry_after}
    result = get_index().search(query, caller, limits_for(caller).per_type_limit)
    return {**result, 'error': None, 'retryAfter': None}
