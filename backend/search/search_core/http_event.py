"""The HTTP API (payload format 2.0) event of `GET /api/search` and `GET /api/search/member`, reduced to what a search
needs. Pure: no AWS in here."""
from dataclasses import dataclass
from typing import Any, Mapping, Optional

from .visibility import Caller


@dataclass(frozen=True)
class SearchRequest:
    query: str                       # as typed; guarded and trimmed by `guard_query`
    caller: Caller                   # guest on the public route, the signed-in user on the member route
    source_ip: Optional[str] = None  # what API Gateway saw, used to count guests


def parse_request(event: Mapping[str, Any]) -> SearchRequest:
    """Who is calling comes from the authorizer's validated claims, never from the query string or a header."""
    context = event.get('requestContext') or {}
    claims = ((context.get('authorizer') or {}).get('jwt') or {}).get('claims')
    params = event.get('queryStringParameters') or {}
    query = params.get('query')
    return SearchRequest(
        query=query if isinstance(query, str) else '',
        caller=Caller.from_jwt_claims(claims),
        source_ip=(context.get('http') or {}).get('sourceIp'),
    )
