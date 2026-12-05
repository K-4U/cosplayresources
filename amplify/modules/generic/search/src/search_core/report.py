"""Python twin of `reportError` in amplify/modules/generic/shared/sentry.ts: one structured JSON line on stderr (CloudWatch, always) and
Sentry where it is switched on (production = the `main` branch, via the SENTRY_* env vars backend.ts sets on every Lambda).
The same Logs Insights filter as for the Node Lambdas finds the line (`handled_error`). The query text is never passed in:
callers give a handler/stage label, not the event."""
import json
import os
import sys
import traceback
from typing import Any, Optional

# Same list as BLOCKED_FIELDS in amplify/modules/generic/shared/sentry.ts (compared without case and punctuation).
_BLOCKED = {'password', 'token', 'authorization', 'cookie', 'code', 'secret', 'refreshtoken', 'idtoken', 'accesstoken'}


def _normalise(name: str) -> str:
    return ''.join(ch for ch in name.lower() if ch.isalnum())


def _scrub(value: Any, depth: int = 0) -> Any:
    if depth > 8:
        return '[MaxDepth]'
    if isinstance(value, str):
        return value if len(value) <= 2000 else value[:2000] + '…'
    if isinstance(value, (list, tuple)):
        return [_scrub(entry, depth + 1) for entry in value]
    if isinstance(value, dict):
        return {key: '[Filtered]' if _normalise(str(key)) in _BLOCKED else _scrub(entry, depth + 1) for key, entry in value.items()}
    return value


_sentry_ready: Optional[bool] = None


def _init_sentry() -> bool:
    global _sentry_ready
    if _sentry_ready is None:
        _sentry_ready = False
        dsn = os.environ.get('SENTRY_DSN_BACKEND')
        if os.environ.get('SENTRY_ENABLED') == 'true' and dsn:
            try:
                import sentry_sdk
                sentry_sdk.init(
                    dsn=dsn,
                    environment=os.environ.get('SENTRY_ENVIRONMENT') or None,
                    release=os.environ.get('SENTRY_RELEASE') or None,
                )
                _sentry_ready = True
            except Exception as error:  # noqa: BLE001
                print(f'[sentry] Backend init failed. Continuing without telemetry: {error!r}', file=sys.stderr)
    return _sentry_ready


def _send_to_sentry(error: BaseException, extra: Optional[dict]) -> None:
    if not _init_sentry():
        return
    try:
        import sentry_sdk
        with sentry_sdk.new_scope() as scope:
            if extra:
                scope.set_context('handled_error', _scrub(extra))
            sentry_sdk.capture_exception(error)
        sentry_sdk.flush(timeout=2)  # Lambda freezes right after the response: send now or maybe never
    except Exception as capture_error:  # noqa: BLE001
        print(f'[sentry] capture_exception failed: {capture_error!r}', file=sys.stderr)


def report_error(error: BaseException, extra: Optional[dict] = None) -> None:
    try:
        line = {
            'event': 'handled_error',
            **_scrub(extra or {}),
            'error': {
                'name': type(error).__name__,
                'message': str(error),
                'stack': ''.join(traceback.format_exception(type(error), error, error.__traceback__)),
            },
        }
        print(json.dumps(line), file=sys.stderr)
    except Exception:  # noqa: BLE001
        print(f'[report_error] could not serialise the failure: {error!r}', file=sys.stderr)
    _send_to_sentry(error, extra)
