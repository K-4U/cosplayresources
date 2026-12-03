"""Warm-container cache of the index. The Lambda container keeps it between calls; it is rebuilt after the TTL."""
import time
from typing import Callable, Optional

from .engine import SearchIndex

TTL_SECONDS = 60
RETRY_AFTER_FAILURE_SECONDS = 10  # a failed rebuild keeps serving the old index and tries again soon, not on every call


class IndexCache:
    def __init__(
        self,
        load: Callable[[], SearchIndex],
        ttl: float = TTL_SECONDS,
        now: Callable[[], float] = time.monotonic,
        on_error: Optional[Callable[[Exception], None]] = None,
    ):
        self._load = load
        self._ttl = ttl
        self._now = now
        self._on_error = on_error
        self._index: Optional[SearchIndex] = None
        self._expires_at = 0.0

    def get(self) -> SearchIndex:
        now = self._now()
        if self._index is not None and now < self._expires_at:
            return self._index
        try:
            self._index = self._load()
            self._expires_at = now + self._ttl
        except Exception as error:  # noqa: BLE001
            if self._index is None:
                raise  # nothing to fall back on (first call of a cold container)
            if self._on_error:
                self._on_error(error)
            self._expires_at = now + RETRY_AFTER_FAILURE_SECONDS
        return self._index
