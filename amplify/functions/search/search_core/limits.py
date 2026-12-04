"""Cheap guards that run BEFORE anything is searched or counted: query length, hit caps per tier, and who the caller
is for rate limiting (user id, or the real client IP for guests). Decisions: brainstorms/2026-12-03-global-search.md."""
import ipaddress
from dataclasses import dataclass
from typing import Mapping, Optional

from .visibility import Caller, tier_of

# Error codes the frontend maps to messages (nl/en).
QUERY_TOO_SHORT = 'QUERY_TOO_SHORT'
QUERY_TOO_LONG = 'QUERY_TOO_LONG'
RATE_LIMITED = 'RATE_LIMITED'


class SearchError(Exception):
    """A refusal the client can act on. `retry_after` (seconds) is only set for RATE_LIMITED."""

    def __init__(self, code: str, retry_after: Optional[int] = None):
        super().__init__(code)
        self.code = code
        self.retry_after = retry_after


@dataclass(frozen=True)
class TierLimits:
    min_chars: int
    max_chars: int
    per_type_limit: int  # hits returned per type; the response says "20+" / "50+" when more exist
    per_minute: int      # searches per fixed 1-minute window


# One place for every number. Guests get bigger guards: they are anonymous and share IPs (wifi at a convention).
# Staff searches like a member (they only see more rows).
LIMITS = {
    'guest': TierLimits(min_chars=3, max_chars=60, per_type_limit=20, per_minute=5),
    'member': TierLimits(min_chars=2, max_chars=100, per_type_limit=50, per_minute=30),
}


def limits_for(caller: Caller) -> TierLimits:
    return LIMITS['guest'] if tier_of(caller) == 'guest' else LIMITS['member']


def guard_query(raw_query: Optional[str], caller: Caller) -> str:
    """Trimmed query, or SearchError. Counts characters of the trimmed text, so "  a " is too short."""
    query = (raw_query or '').strip()
    limits = limits_for(caller)
    if len(query) < limits.min_chars:
        raise SearchError(QUERY_TOO_SHORT)
    if len(query) > limits.max_chars:
        raise SearchError(QUERY_TOO_LONG)
    return query


UNKNOWN_IP = 'unknown'


def client_ip(headers: Optional[Mapping[str, str]]) -> str:
    """The real client IP of an API-key (guest) call, from `x-forwarded-for`.

    Verified on a sandbox: AppSync sits behind CloudFront, which APPENDS the address it saw. Everything before that is
    whatever the client sent (spoofable), the last entry is the CloudFront edge, so the second-to-last entry is the
    client. Anything unexpected (header missing, one entry, not an IP) falls into ONE shared "unknown" bucket: strict,
    but never exploitable by sending garbage. IPv6 is cut to its /64 because one household rotates addresses inside it.
    """
    value = next((v for k, v in (headers or {}).items() if k.lower() == 'x-forwarded-for'), '')
    parts = [part.strip() for part in value.split(',') if part.strip()]
    if len(parts) < 2:
        return UNKNOWN_IP
    try:
        address = ipaddress.ip_address(parts[-2])
    except ValueError:
        return UNKNOWN_IP
    if isinstance(address, ipaddress.IPv6Address):
        return str(ipaddress.ip_network(f'{address}/64', strict=False).network_address) + '/64'
    return str(address)


def limiter_key(caller: Caller, headers: Optional[Mapping[str, str]]) -> str:
    """Who gets counted: the signed-in user id, otherwise the client IP."""
    return f'user#{caller.sub}' if caller.sub else f'ip#{client_ip(headers)}'
