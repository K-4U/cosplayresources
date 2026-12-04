import sys
import types

import pytest

from search_core import report


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    """Every test starts un-initialised and with no SENTRY_* variables."""
    monkeypatch.setattr(report, '_sentry_ready', None)
    for name in ('SENTRY_ENABLED', 'SENTRY_DSN_BACKEND', 'SENTRY_ENVIRONMENT', 'SENTRY_RELEASE'):
        monkeypatch.delenv(name, raising=False)


def fake_sentry(monkeypatch):
    calls = {'init': [], 'captured': [], 'contexts': [], 'flush': []}

    class Scope:
        def set_context(self, key, value):
            calls['contexts'].append((key, value))

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

    module = types.SimpleNamespace(
        init=lambda **kwargs: calls['init'].append(kwargs),
        new_scope=lambda: Scope(),
        capture_exception=lambda error: calls['captured'].append(error),
        flush=lambda timeout: calls['flush'].append(timeout),
    )
    monkeypatch.setitem(sys.modules, 'sentry_sdk', module)
    return calls


def test_sentry_stays_off_unless_enabled_with_a_dsn(monkeypatch):
    calls = fake_sentry(monkeypatch)
    report.report_error(ValueError('x'), {'handler': 'search'})                 # nothing set
    monkeypatch.setattr(report, '_sentry_ready', None)
    monkeypatch.setenv('SENTRY_ENABLED', 'false')
    monkeypatch.setenv('SENTRY_DSN_BACKEND', 'https://key@example.test/1')
    report.report_error(ValueError('x'), {'handler': 'search'})                 # sandbox / branch deploys
    monkeypatch.setattr(report, '_sentry_ready', None)
    monkeypatch.setenv('SENTRY_ENABLED', 'true')
    monkeypatch.delenv('SENTRY_DSN_BACKEND')
    report.report_error(ValueError('x'), {'handler': 'search'})                 # production without a DSN
    assert calls['init'] == [] and calls['captured'] == []


def test_on_production_the_error_goes_to_sentry_with_scrubbed_context_and_is_flushed(monkeypatch):
    calls = fake_sentry(monkeypatch)
    monkeypatch.setenv('SENTRY_ENABLED', 'true')
    monkeypatch.setenv('SENTRY_DSN_BACKEND', 'https://key@example.test/1')
    monkeypatch.setenv('SENTRY_ENVIRONMENT', 'production')
    monkeypatch.setenv('SENTRY_RELEASE', 'abc123')
    error = RuntimeError('scan failed')
    report.report_error(error, {'handler': 'search', 'stage': 'handler', 'token': 'secret'})
    assert calls['init'] == [{'dsn': 'https://key@example.test/1', 'environment': 'production', 'release': 'abc123'}]
    assert calls['captured'] == [error]
    assert calls['contexts'] == [('handled_error', {'handler': 'search', 'stage': 'handler', 'token': '[Filtered]'})]
    assert calls['flush'] == [2]


def test_sentry_is_initialised_once_per_container(monkeypatch):
    calls = fake_sentry(monkeypatch)
    monkeypatch.setenv('SENTRY_ENABLED', 'true')
    monkeypatch.setenv('SENTRY_DSN_BACKEND', 'https://key@example.test/1')
    report.report_error(ValueError('a'))
    report.report_error(ValueError('b'))
    assert len(calls['init']) == 1 and len(calls['captured']) == 2


def test_a_broken_sentry_never_breaks_the_caller_and_cloudwatch_still_gets_the_line(monkeypatch, capsys):
    module = types.SimpleNamespace(
        init=lambda **kwargs: None,
        new_scope=lambda: (_ for _ in ()).throw(RuntimeError('sdk exploded')),
        capture_exception=lambda error: None, flush=lambda timeout: None,
    )
    monkeypatch.setitem(sys.modules, 'sentry_sdk', module)
    monkeypatch.setenv('SENTRY_ENABLED', 'true')
    monkeypatch.setenv('SENTRY_DSN_BACKEND', 'https://key@example.test/1')
    report.report_error(ValueError('boom'), {'handler': 'search'})
    err = capsys.readouterr().err
    assert '"event": "handled_error"' in err and 'capture_exception failed' in err


def test_a_failing_init_is_logged_and_retried_never(monkeypatch, capsys):
    module = types.SimpleNamespace(init=lambda **kwargs: (_ for _ in ()).throw(ValueError('bad dsn')))
    monkeypatch.setitem(sys.modules, 'sentry_sdk', module)
    monkeypatch.setenv('SENTRY_ENABLED', 'true')
    monkeypatch.setenv('SENTRY_DSN_BACKEND', 'nonsense')
    report.report_error(ValueError('one'))
    report.report_error(ValueError('two'))
    assert capsys.readouterr().err.count('Backend init failed') == 1


def test_with_the_real_sdk_an_event_reaches_the_transport_without_the_query(monkeypatch):
    """Not a mock: the installed sentry-sdk, a capturing transport instead of the network."""
    import sentry_sdk
    from sentry_sdk.transport import Transport

    sent = []

    class Capture(Transport):
        def capture_envelope(self, envelope):
            sent.append(envelope)

    monkeypatch.setenv('SENTRY_ENABLED', 'true')
    monkeypatch.setenv('SENTRY_DSN_BACKEND', 'https://key@example.test/1')
    original_init = sentry_sdk.init
    monkeypatch.setattr(sentry_sdk, 'init', lambda **kwargs: original_init(**kwargs, transport=Capture()))
    try:
        report.report_error(RuntimeError('real failure'), {'handler': 'search', 'stage': 'handler'})
    finally:
        sentry_sdk.get_client().close()
    events = [item.payload.json for envelope in sent for item in envelope.items if item.type == 'event']
    assert len(events) == 1
    assert events[0]['exception']['values'][0]['value'] == 'real failure'
    assert events[0]['contexts']['handled_error'] == {'handler': 'search', 'stage': 'handler'}
