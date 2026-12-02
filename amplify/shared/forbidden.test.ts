import assert from 'node:assert/strict';
import {afterEach, beforeEach, describe, it} from 'node:test';
import {ForbiddenError, isForbiddenError, withForbiddenLogging} from './forbidden';

/** Captures what the handler writes with console.warn (the line CloudWatch receives). */
let lines: string[] = [];
const originalWarn = console.warn;
beforeEach(() => {
    lines = [];
    console.warn = (line: unknown) => { lines.push(String(line)); };
});
afterEach(() => { console.warn = originalWarn; });

const member = {sub: 'sub-1', username: 'secret-username', claims: {nickname: 'Secret Nick', email: 'a@b.c'}, groups: ['User']};

describe('ForbiddenError', () => {
    it('is recognised by name, so it survives bundling and Sentry\'s hint object', () => {
        assert.equal(isForbiddenError(new ForbiddenError()), true);
        assert.equal(isForbiddenError(new Error('Unauthorized')), false);
        assert.equal(isForbiddenError('Unauthorized'), false);
        assert.equal(isForbiddenError(undefined), false);
    });

    it('defaults to the message the client has always seen', () => {
        assert.equal(new ForbiddenError().message, 'Unauthorized');
    });
});

describe('withForbiddenLogging', () => {
    it('logs one JSON line per refusal and still throws it to the client', async () => {
        const handler = withForbiddenLogging('softDeleteComment', async (_event: { identity?: unknown }) => {
            throw new ForbiddenError('Unauthorized', {reason: 'not_author_or_moderator', targetId: 'c-1'});
        });

        await assert.rejects(handler({identity: member}), {name: 'ForbiddenError', message: 'Unauthorized'});

        assert.equal(lines.length, 1);
        assert.deepEqual(JSON.parse(lines[0]!), {
            event: 'authorization_denied',
            operation: 'softDeleteComment',
            callerSub: 'sub-1',
            callerGroups: ['User'],
            message: 'Unauthorized',
            reason: 'not_author_or_moderator',
            targetId: 'c-1',
        });
    });

    it('logs the caller\'s id and groups only: never a name, email or username', async () => {
        const handler = withForbiddenLogging('op', async (_event: { identity?: unknown }) => { throw new ForbiddenError(); });
        await assert.rejects(handler({identity: member}));

        for (const personal of ['secret-username', 'Secret Nick', 'a@b.c']) {
            assert.equal(lines[0]!.includes(personal), false, `${personal} must not be logged`);
        }
    });

    it('records a caller without an identity as anonymous', async () => {
        const handler = withForbiddenLogging('op', async (_event: { identity?: unknown }) => { throw new ForbiddenError('Unauthorized', {reason: 'not_signed_in'}); });
        await assert.rejects(handler({}));

        assert.equal(JSON.parse(lines[0]!).callerSub, 'anonymous');
        assert.deepEqual(JSON.parse(lines[0]!).callerGroups, []);
    });

    it('does not log (and still throws) any other error: those are real failures for Sentry', async () => {
        const handler = withForbiddenLogging('op', async (_event: { identity?: unknown }) => { throw new Error('DynamoDB exploded'); });
        await assert.rejects(handler({identity: member}), /DynamoDB exploded/);
        assert.equal(lines.length, 0);
    });

    it('returns the handler\'s result untouched when nobody is refused', async () => {
        const handler = withForbiddenLogging('op', async (_event: { identity?: unknown }) => true);
        assert.equal(await handler({identity: member}), true);
        assert.equal(lines.length, 0);
    });
});
