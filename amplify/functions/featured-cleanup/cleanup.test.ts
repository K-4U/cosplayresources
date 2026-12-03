import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {createCleanup} from './cleanup';

const ID = '0b6c5a1e-1111-4222-8333-444455556666';

/** Records every command in order and keeps an in-memory bucket. */
function setup(initialKeys: string[], rowExists = true) {
    const objects = new Set(initialKeys);
    const calls: string[] = [];
    const invalidations: string[][] = [];

    const s3 = {
        send: async (command: any) => {
            const input = command.input;
            if (command.constructor.name === 'ListObjectsV2Command') {
                const all = [...objects].filter(k => k.startsWith(input.Prefix)).sort();
                const start = input.ContinuationToken ? Number(input.ContinuationToken) : 0;
                const more = start + 2 < all.length;
                return {Contents: all.slice(start, start + 2).map(Key => ({Key})), IsTruncated: more, NextContinuationToken: more ? String(start + 2) : undefined};
            }
            if (command.constructor.name === 'DeleteObjectsCommand') {
                calls.push('s3:delete');
                for (const {Key} of input.Delete.Objects) objects.delete(Key);
                return {};
            }
            throw new Error(`Unexpected S3 command ${command.constructor.name}`);
        },
    };
    const dynamo = {
        send: async (command: any) => {
            const name = command.constructor.name;
            if (name === 'GetItemCommand') return rowExists ? {Item: {id: {S: ID}}} : {};
            if (name === 'DeleteItemCommand') {
                assert.equal(command.input.TableName, 'FeaturedCosplay');
                assert.deepEqual(command.input.Key, {id: {S: ID}});
                calls.push('dynamo:delete');
                return {};
            }
            throw new Error(`Unexpected DynamoDB command ${name}`);
        },
    };
    const cloudfront = {
        send: async (command: any) => {
            assert.equal(command.constructor.name, 'CreateInvalidationCommand');
            calls.push('cloudfront:invalidate');
            invalidations.push(command.input.InvalidationBatch.Paths.Items);
            assert.ok(command.input.InvalidationBatch.CallerReference);
            return {};
        },
    };
    const run = createCleanup({
        s3: s3 as any, dynamo: dynamo as any, cloudfront: cloudfront as any,
        bucketName: 'b', table: 'FeaturedCosplay', distributionId: 'DIST1',
    });
    return {run, objects, calls, invalidations};
}

const admin = {groups: ['Admin']};
const moderator = {groups: ['Moderator']};
const allKeys = [
    `featured/originals/${ID}/v1.jpg`, `featured/originals/${ID}/v2.png`,
    ...[480, 960, 1600].flatMap(w => [`featured/resized/${w}/${ID}/v1.webp`, `featured/resized/${w}/${ID}/v2.webp`]),
];
const otherEntry = ['featured/originals/other/v1.jpg', 'featured/resized/480/other/v1.webp', 'screenshots/x.jpg'];

describe('removeFeaturedCosplay', () => {
    it('deletes all objects of the entry (not of others), then invalidates, then deletes the row LAST', async () => {
        const t = setup([...allKeys, ...otherEntry]);
        assert.equal(await t.run(admin, ID), true);

        assert.deepEqual([...t.objects].sort(), [...otherEntry].sort());
        assert.ok(t.calls.indexOf('cloudfront:invalidate') > t.calls.lastIndexOf('s3:delete'), 'invalidate only after every delete');
        assert.deepEqual(t.calls.slice(-2), ['cloudfront:invalidate', 'dynamo:delete']);
        assert.deepEqual(t.invalidations, [[
            `/featured/resized/480/${ID}/*`, `/featured/resized/960/${ID}/*`, `/featured/resized/1600/${ID}/*`,
        ]]);
    });

    it('is allowed for moderators and idempotent (row and objects already gone)', async () => {
        const t = setup([], false);
        assert.equal(await t.run(moderator, ID), true);
        assert.deepEqual(t.calls, ['cloudfront:invalidate', 'dynamo:delete']);
    });

    it('accepts groups from the claims fallback', async () => {
        const t = setup(allKeys);
        assert.equal(await t.run({claims: {'cognito:groups': ['Moderator']}}, ID), true);
    });

    it('rejects callers outside Admin/Moderator without touching anything', async () => {
        for (const identity of [undefined, null, {groups: ['User']}, {groups: null}, {}, {claims: {}}]) {
            const t = setup(allKeys);
            // A ForbiddenError, so the handler logs it to CloudWatch and Sentry ignores it.
            await assert.rejects(t.run(identity, ID), {name: 'ForbiddenError', message: 'Unauthorized'});
            assert.deepEqual(t.calls, []);
            assert.equal(t.objects.size, allKeys.length);
        }
    });

    it('rejects ids that are not plain tokens (they are recursive delete prefixes)', async () => {
        for (const bad of ['', '../..', 'a/b', '*', undefined, 123]) {
            const t = setup(allKeys);
            await assert.rejects(t.run(admin, bad), /Invalid id/);
            assert.deepEqual(t.calls, []);
        }
    });

    it('keeps the row (no invalidation, no row delete) when the purge fails so the admin can retry', async () => {
        const calls: string[] = [];
        const failing = createCleanup({
            s3: {send: async () => { throw new Error('S3 down'); }} as any,
            dynamo: {send: async (c: any) => { calls.push(c.constructor.name); return {Item: {}}; }} as any,
            cloudfront: {send: async () => { calls.push('invalidate'); }} as any,
            bucketName: 'b', table: 'FeaturedCosplay', distributionId: 'DIST1',
        });
        await assert.rejects(failing(admin, ID), /S3 down/);
        assert.deepEqual(calls, ['GetItemCommand']);
    });
});
