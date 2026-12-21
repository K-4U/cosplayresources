import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {createRelay, envelopeUrl, isFeedbackEnvelope} from './core';

const DSN = 'https://key@o1.ingest.de.sentry.io/42';
const envelope = (type: string, payload: string | Buffer = '{}') => Buffer.concat([Buffer.from(`{"event_id":"1"}\n{"type":"${type}"}\n`), Buffer.from(payload)]);

function setup(answer: () => Promise<Response>, dsn = DSN) {
    const calls: {url: string; init: RequestInit}[] = [];
    const reported: unknown[] = [];
    const relay = createRelay({
        dsn,
        fetch: (async (url: string, init: RequestInit) => {
            calls.push({url, init});
            return answer();
        }) as typeof fetch,
        report: (error) => reported.push(error),
    });
    return {relay, calls, reported};
}

describe('envelopeUrl', () => {
    it('builds the endpoint of the project', () => {
        assert.equal(envelopeUrl(DSN), 'https://o1.ingest.de.sentry.io/api/42/envelope/?sentry_version=7&sentry_key=key');
    });
    it('refuses anything that is not a DSN', () => {
        for (const dsn of ['', 'nonsense', 'http://key@host/42', 'https://host/42', 'https://key@host/']) assert.equal(envelopeUrl(dsn), null);
    });
});

describe('isFeedbackEnvelope', () => {
    it('takes feedback only', () => {
        assert.equal(isFeedbackEnvelope(envelope('feedback')), true);
        for (const body of [envelope('event'), envelope('transaction'), Buffer.from(''), Buffer.from('a\nb\nc'), Buffer.from('{}\nnull\n')]) {
            assert.equal(isFeedbackEnvelope(body), false);
        }
    });
});

describe('relay', () => {
    it('passes a report on byte for byte (screenshots are binary) and answers 202', async () => {
        const {relay, calls} = setup(async () => new Response('{}'));
        const body = envelope('feedback', Buffer.from([0x89, 0x50, 0xff, 0x00, 0x0a]));
        assert.deepEqual(await relay('POST', body), {statusCode: 202});
        assert.deepEqual(Buffer.from(calls[0]!.init.body as Uint8Array), body);
        assert.deepEqual(calls[0]!.init.headers, {'content-type': 'application/x-sentry-envelope'});
    });
    it('sends nothing for another method or another kind of envelope', async () => {
        const {relay, calls} = setup(async () => new Response('{}'));
        assert.deepEqual(await relay('GET', envelope('feedback')), {statusCode: 405});
        assert.deepEqual(await relay('POST', envelope('transaction')), {statusCode: 400});
        assert.equal(calls.length, 0);
    });
    it('reports a refusal, a failed request and a missing DSN', async () => {
        const refused = setup(async () => new Response('', {status: 403}));
        assert.deepEqual(await refused.relay('POST', envelope('feedback')), {statusCode: 502});
        const limited = setup(async () => new Response('', {status: 429}));
        assert.deepEqual(await limited.relay('POST', envelope('feedback')), {statusCode: 429});
        const failed = setup(async () => { throw new Error('down'); });
        assert.deepEqual(await failed.relay('POST', envelope('feedback')), {statusCode: 502});
        const unset = setup(async () => new Response('{}'), '');
        assert.deepEqual(await unset.relay('POST', envelope('feedback')), {statusCode: 503});
        for (const {reported} of [refused, limited, failed, unset]) assert.equal(reported.length, 1);
    });
});
