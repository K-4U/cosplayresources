"""Fixed 1-minute window counter per user/IP. One atomic DynamoDB ADD per search, rows expire through TTL."""
import time
from typing import Callable, Optional, Protocol

from .limits import RATE_LIMITED, SearchError, limits_for
from .visibility import Caller

WINDOW_SECONDS = 60


class Counter(Protocol):
    def increment(self, key: str, expires_at: int) -> int:
        """Add 1 to `key` and return the new value."""


class DynamoCounter:
    """`pk` (string) is the partition key; enable TTL on `expiresAt`. `count` is a DynamoDB reserved word, hence the alias."""

    def __init__(self, table_name: str, client=None):
        if client is None:
            import boto3  # in the Lambda runtime, not in the dev requirements
            client = boto3.client('dynamodb')
        self._table = table_name
        self._client = client

    def increment(self, key: str, expires_at: int) -> int:
        response = self._client.update_item(
            TableName=self._table,
            Key={'pk': {'S': key}},
            UpdateExpression='ADD #count :one SET expiresAt = :expires',
            ExpressionAttributeNames={'#count': 'count'},
            ExpressionAttributeValues={':one': {'N': '1'}, ':expires': {'N': str(expires_at)}},
            ReturnValues='UPDATED_NEW',
        )
        return int(response['Attributes']['count']['N'])


class RateLimiter:
    def __init__(
        self,
        counter: Counter,
        now: Callable[[], float] = time.time,
        on_error: Optional[Callable[[Exception], None]] = None,
    ):
        self._counter = counter
        self._now = now
        self._on_error = on_error

    def check(self, caller: Caller, key: str) -> None:
        """Count this search; raise SearchError(RATE_LIMITED, retry_after) when the window's budget is used up.

        A broken counter FAILS OPEN: search is read-only and cheap, and if DynamoDB is down the site is down anyway.
        The error is handed to `on_error` (the Lambda reports it) so it is never silent.
        """
        now = int(self._now())
        window = now // WINDOW_SECONDS
        window_end = (window + 1) * WINDOW_SECONDS
        try:
            # Kept two windows so a clock skew between containers can't expire a row that is still being counted.
            count = self._counter.increment(f'search#{key}#{window}', window_end + WINDOW_SECONDS)
        except Exception as error:  # noqa: BLE001 - deliberately broad: any failure of the counter must not block search
            if self._on_error:
                self._on_error(error)
            return
        if count > limits_for(caller).per_minute:
            raise SearchError(RATE_LIMITED, retry_after=max(1, window_end - now))
