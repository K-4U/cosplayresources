"""Who may see what. The Lambda reads the tables with IAM, so it bypasses the schema's auth rules and enforces them here."""
from typing import Literal, Mapping, Sequence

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
    """Who is calling, from the AppSync identity (never from arguments): Cognito `sub` (None for guests) and groups."""

    def __init__(self, sub: str | None = None, groups: Sequence[str] = ()):
        self.sub = sub
        self.groups = tuple(groups)

    @classmethod
    def from_identity(cls, identity: Mapping | None) -> 'Caller':
        """AppSync `identity` for Cognito callers has `sub` and `groups`; it is None for API-key callers."""
        if not identity:
            return cls()
        groups = identity.get('groups')
        if not isinstance(groups, list):
            claim = (identity.get('claims') or {}).get('cognito:groups')
            groups = [g for g in claim if isinstance(g, str)] if isinstance(claim, list) else []
        sub = identity.get('sub') or (identity.get('claims') or {}).get('sub')
        return cls(sub=sub, groups=groups)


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
