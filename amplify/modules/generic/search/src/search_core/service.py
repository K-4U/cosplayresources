"""One search call, from the AppSync event to the response. No AWS in here: the index, limiter and clock are passed in."""
from typing import Any, Callable, Mapping, Optional

from .engine import SearchIndex
from .limits import SearchError, guard_query, limiter_key, limits_for
from .ratelimit import RateLimiter
from .visibility import Caller

ECHO_MAX = 200  # a refused query is echoed back (trimmed, cut) so the client can show what was refused


def handle_search(event: Mapping[str, Any], get_index: Callable[[], SearchIndex], limiter: RateLimiter) -> dict[str, Any]:
    """Expected refusals (too short, too long, rate limited) are RETURNED as `error` (+ `retryAfter`), not thrown:
    they are the normal outcome of bad input, not failures, and the client must not toast them."""
    caller = Caller.from_identity(event.get('identity'))
    raw = ((event.get('arguments') or {}).get('query') or '').strip()
    headers: Optional[Mapping[str, str]] = (event.get('request') or {}).get('headers')
    try:
        query = guard_query(raw, caller)
        limiter.check(caller, limiter_key(caller, headers))
    except SearchError as refusal:
        return {'query': raw[:ECHO_MAX], 'groups': [], 'error': refusal.code, 'retryAfter': refusal.retry_after}
    include_closed = bool((event.get('arguments') or {}).get('includeClosed'))
    result = get_index().search(query, caller, limits_for(caller).per_type_limit, include_closed)
    return {**result, 'error': None, 'retryAfter': None}
