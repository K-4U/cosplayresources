"""Who may see what. The Lambda reads the tables with IAM, so it bypasses the schema's auth rules and enforces them here."""
import re
from typing import Any, Literal, Mapping, Sequence

SearchType = Literal['tip', 'store', 'profile', 'news']
SearchStatus = Literal['live', 'unpublished', 'deleted']
SearchTier = Literal['guest', 'member', 'staff']

SEARCH_TYPES: tuple[SearchType, ...] = ('tip', 'store', 'profile', 'news')

# Staff (Moderator/Admin) additionally see unpublished and soft-deleted live rows, shown with a badge.
STAFF_GROUPS = ('Admin', 'Moderator')

# Groups that may search a source at all. Empty = public. A future group-gated module is declared HERE: add its type
# to SEARCH_TYPES and list the Cognito group(s); its hits are filtered out for everyone else. Admin always passes
# (every schema rule has `allow.group('Admin')`); Moderator only if listed.
SOURCE_GROUPS: dict[str, list[str]] = {
    'tip': [],
    'store': [],
    'profile': [],
    'news': [],
}


class Caller:
    """Who is calling, from the JWT claims API Gateway validated (never from the query): Cognito `sub` (None for guests) and groups."""

    def __init__(self, sub: str | None = None, groups: Sequence[str] = ()):
        self.sub = sub
        self.groups = tuple(groups)

    @classmethod
    def from_jwt_claims(cls, claims: Mapping | None) -> 'Caller':
        """`requestContext.authorizer.jwt.claims` of an HTTP API event. It only exists on a route with the JWT authorizer
        (`/api/search/member`); on the public route (`/api/search`) it is absent and the caller is a guest."""
        if not claims or not claims.get('sub'):
            return cls()
        return cls(sub=str(claims['sub']), groups=parse_groups(claims.get('cognito:groups')))


def parse_groups(raw: Any) -> list[str]:
    """HTTP API flattens the `cognito:groups` array claim to a string: `[Admin User]`, `["Admin","User"]` or `Admin,User`."""
    if isinstance(raw, (list, tuple)):
        return [group for group in raw if isinstance(group, str) and group]
    if not isinstance(raw, str):
        return []
    cleaned = raw.strip()
    if cleaned.startswith('[') and cleaned.endswith(']'):
        cleaned = cleaned[1:-1]
    return [part.replace('"', '').strip() for part in re.split(r'[,\s]+', cleaned) if part.replace('"', '').strip()]


def is_staff(caller: Caller) -> bool:
    return any(group in STAFF_GROUPS for group in caller.groups)


def tier_of(caller: Caller) -> SearchTier:
    if is_staff(caller):
        return 'staff'
    return 'member' if caller.sub else 'guest'


def can_search_source(search_type: str, caller: Caller) -> bool:
    """May this caller search this kind of content at all?"""
    required = SOURCE_GROUPS[search_type]
    if not required:
        return True
    return 'Admin' in caller.groups or any(group in required for group in caller.groups)


def can_see(search_type: str, status: str, caller: Caller) -> bool:
    """Source gate first, then live-only for everyone but staff."""
    if not can_search_source(search_type, caller):
        return False
    return status == 'live' or is_staff(caller)


def status_of(item: Mapping) -> SearchStatus:
    """Same rule as the app and the lists: only an explicit published=True is visible; a soft-deleted row is 'deleted'."""
    if item.get('deletedAt'):
        return 'deleted'
    return 'live' if item.get('published') is True else 'unpublished'
