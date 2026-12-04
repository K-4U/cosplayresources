"""HTTP API Lambda for `GET /api/search` (guests) and `GET /api/search/member` (signed in, JWT authorizer). Wiring only;
the logic is in search_core/ (and tested there)."""
import json
import os

from search_core.cache import IndexCache
from search_core.http_event import parse_request
from search_core.ratelimit import DynamoCounter, RateLimiter
from search_core.report import report_error
from search_core.service import handle_search
from search_core.source import load_index, scan_table

_deps = None


def _dependencies():
    """Built on first use and kept for the life of the warm container (index cache, boto3 client)."""
    global _deps
    if _deps is None:
        import boto3
        client = boto3.client('dynamodb')
        tables = {
            'tip': os.environ['TIP_TABLE'], 'store': os.environ['STORE_TABLE'], 'news': os.environ['NEWS_TABLE'],
            'profile': os.environ['PROFILE_TABLE'], 'tipTag': os.environ['TIP_TAG_TABLE'], 'storeTag': os.environ['STORE_TAG_TABLE'],
        }
        on_cache_error = lambda error: report_error(error, {'handler': 'search', 'stage': 'rebuild-index'})  # noqa: E731
        cache = IndexCache(lambda: load_index(lambda table: scan_table(client, table), tables), on_error=on_cache_error)
        limiter = RateLimiter(
            DynamoCounter(os.environ['RATE_LIMIT_TABLE'], client),
            on_error=lambda error: report_error(error, {'handler': 'search', 'stage': 'rate-limit-counter'}),
        )
        _deps = (cache, limiter)
    return _deps


def _json(status: int, body) -> dict:
    return {'statusCode': status, 'headers': {'content-type': 'application/json'}, 'body': json.dumps(body)}


def handler(event, context):
    try:
        cache, limiter = _dependencies()
        return _json(200, handle_search(parse_request(event), cache.get, limiter))
    except Exception as error:  # noqa: BLE001 - logged with context; the client gets a plain 500 (details stay in the logs)
        report_error(error, {'handler': 'search', 'stage': 'handler'})
        return _json(500, {'message': 'Internal error'})
