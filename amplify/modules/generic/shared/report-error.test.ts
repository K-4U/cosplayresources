import assert from 'node:assert/strict';
import {afterEach, beforeEach, describe, it} from 'node:test';
import {reportError} from './sentry';

/** Captures what the handler writes with console.error (the line CloudWatch receives). */
let lines: string[] = [];
const originalError = console.error;
beforeEach(() => {
    lines = [];
    console.error = (line: unknown) => { lines.push(String(line)); };
});
afterEach(() => { console.error = originalError; });

describe('reportError', () => {
    it('always writes one structured line for CloudWatch, even where Sentry is off', () => {
        reportError(new Error('boom'), {handler: 'demo', stage: 'step-1'});

        assert.equal(lines.length, 1);
        const entry = JSON.parse(lines[0]);
        assert.equal(entry.event, 'handled_error');
        assert.equal(entry.handler, 'demo');
        assert.equal(entry.stage, 'step-1');
        assert.equal(entry.error.name, 'Error');
        assert.equal(entry.error.message, 'boom');
        assert.match(entry.error.stack, /boom/);
    });

    it('keeps personal data and member-written text out of the line', () => {
        reportError(new Error('x'), {
            handler: 'demo',
            username: 'someone',
            arguments: {email: 'a@b.example', bio: 'my story', content: 'a tip', nested: {userAttributes: {email: 'a@b.example'}}},
        });

        const line = lines[0];
        assert.doesNotMatch(line, /a@b\.example|my story|a tip/);
        assert.match(line, /someone/);
    });

    it('keeps secrets out of the line', () => {
        reportError(new Error('x'), {handler: 'demo', password: 'hunter2', nested: {token: 'abc'}});

        assert.doesNotMatch(lines[0], /hunter2|abc/);
        assert.match(lines[0], /\[Filtered\]/);
    });

    it('copes with a thrown value that is not an Error', () => {
        reportError('plain string', {handler: 'demo'});
        reportError({status: 42}, {handler: 'demo'});

        assert.equal(lines.length, 2);
        assert.equal(JSON.parse(lines[0]).error.message, 'plain string');
        assert.deepEqual(JSON.parse(lines[1]).error.value, {status: 42});
    });
});
