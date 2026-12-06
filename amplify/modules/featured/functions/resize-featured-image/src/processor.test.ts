import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {beforeEach, describe, it} from 'node:test';
import {ConditionalCheckFailedException} from '@aws-sdk/client-dynamodb';
import sharp from 'sharp';
import {createProcessor, IMMUTABLE_CACHE} from './processor';

const ID = '0b6c5a1e-1111-4222-8333-444455556666';
const BUCKET = 'test-bucket';
const original = (version: string, ext = 'jpg') => `featured/originals/${ID}/${version}.${ext}`;
const variants = (version: string) => [480, 960, 1600].map(w => `featured/resized/${w}/${ID}/${version}.webp`);

const jpeg = (width: number, height: number) =>
    sharp(randomBytes(width * height * 3), {raw: {width, height, channels: 3}}).jpeg().toBuffer();

interface Item {
    imageVersion?: string;
    imageWidth?: number;
    imageHeight?: number;
    updatedAt?: string;
    pendingUpload?: { version: string; state: string; reason?: string };
}

interface PutRecord {
    ContentType?: string;
    CacheControl?: string;
    Metadata?: Record<string, string>;
}

/** In-memory S3 + DynamoDB item + CloudFront that interpret the commands the processor sends. */
class FakeAws {
    objects = new Map<string, Buffer>();
    puts = new Map<string, PutRecord>();
    /** User metadata of the stored originals (what S3 returns on GetObject). */
    metadata = new Map<string, Record<string, string>>();
    item: Item | undefined;
    invalidations: string[][] = [];
    /** Runs right before the conditional promote: simulates a race. */
    beforePromote: (() => void) | undefined;
    /** Runs right after a successful promote: simulates a newer upload arriving before the old versions are cleaned up. */
    afterPromote: (() => void) | undefined;
    getObjectError: Error | undefined;
    pageSize = 2;

    s3 = {
        send: async (command: any) => {
            const input = command.input;
            switch (command.constructor.name) {
                case 'GetObjectCommand': {
                    if (this.getObjectError) throw this.getObjectError;
                    const body = this.objects.get(input.Key);
                    if (!body) throw new Error(`NoSuchKey ${input.Key}`);
                    return {Body: {transformToByteArray: async () => new Uint8Array(body)}, Metadata: this.metadata.get(input.Key)};
                }
                case 'PutObjectCommand':
                    this.objects.set(input.Key, Buffer.from(input.Body));
                    this.puts.set(input.Key, {ContentType: input.ContentType, CacheControl: input.CacheControl, ...(input.Metadata && {Metadata: input.Metadata})});
                    return {};
                case 'ListObjectsV2Command': {
                    const all = [...this.objects.keys()].filter(k => k.startsWith(input.Prefix)).sort();
                    const start = input.ContinuationToken ? Number(input.ContinuationToken) : 0;
                    const page = all.slice(start, start + this.pageSize);
                    const more = start + this.pageSize < all.length;
                    return {Contents: page.map(Key => ({Key})), IsTruncated: more, NextContinuationToken: more ? String(start + this.pageSize) : undefined};
                }
                case 'DeleteObjectsCommand':
                    for (const {Key} of input.Delete.Objects) this.objects.delete(Key);
                    return {};
                default:
                    throw new Error(`Unexpected S3 command ${command.constructor.name}`);
            }
        },
    };

    dynamo = {
        send: async (command: any) => {
            const input = command.input;
            const name = command.constructor.name;
            if (name === 'GetCommand') {
                if (!this.item) return {};
                return {
                    Item: {
                        id: ID,
                        ...(this.item.imageVersion ? {imageVersion: this.item.imageVersion} : {}),
                        ...(this.item.pendingUpload ? {pendingUpload: {version: this.item.pendingUpload.version, state: this.item.pendingUpload.state}} : {}),
                    },
                };
            }
            if (name !== 'UpdateCommand') throw new Error(`Unexpected DynamoDB command ${name}`);

            const values = input.ExpressionAttributeValues;
            const isPromote = input.UpdateExpression.includes('REMOVE');
            if (isPromote) this.beforePromote?.();
            // Both updates are conditional on: row exists AND pendingUpload.version = :v
            if (!this.item || this.item.pendingUpload?.version !== values[':v']) {
                throw new ConditionalCheckFailedException({message: 'conditional check failed', $metadata: {}});
            }
            assert.match(input.ConditionExpression, /attribute_exists\(#id\) AND #pu\.#version = :v/);
            if (isPromote) {
                this.item.imageVersion = values[':v'];
                this.item.imageWidth = values[':imageWidth'];
                this.item.imageHeight = values[':imageHeight'];
                delete this.item.pendingUpload;
                this.afterPromote?.();
            } else {
                this.item.pendingUpload.state = values[':pendingUpload_state'];
                this.item.pendingUpload.reason = values[':pendingUpload_reason'];
            }
            this.item.updatedAt = values[':updatedAt'];
            return {};
        },
    };

    cloudfront = {
        send: async (command: any) => {
            assert.equal(command.constructor.name, 'CreateInvalidationCommand');
            assert.equal(command.input.DistributionId, 'DIST1');
            assert.equal(command.input.InvalidationBatch.Paths.Quantity, command.input.InvalidationBatch.Paths.Items.length);
            this.invalidations.push(command.input.InvalidationBatch.Paths.Items);
            return {};
        },
    };

    processor = () => createProcessor({
        s3: this.s3 as any,
        dynamo: this.dynamo as any,
        cloudfront: this.cloudfront as any,
        sharp,
        bucketName: BUCKET,
        table: 'FeaturedCosplay',
        distributionId: 'DIST1',
    });

    keys() {
        return [...this.objects.keys()].sort();
    }
}

describe('resize processor', () => {
    let aws: FakeAws;
    let img: Buffer;

    beforeEach(async () => {
        aws = new FakeAws();
        img ??= await jpeg(1600, 1200);
    });

    it('first photo: writes variants, promotes pending in one update, keeps the original', async () => {
        aws.item = {pendingUpload: {version: 'v1', state: 'processing'}};
        aws.objects.set(original('v1'), img);

        await aws.processor().processOriginal(original('v1'));

        assert.deepEqual(aws.keys(), [original('v1'), ...variants('v1')].sort());
        for (const key of variants('v1')) {
            assert.deepEqual(aws.puts.get(key), {ContentType: 'image/webp', CacheControl: IMMUTABLE_CACHE});
        }
        assert.equal(IMMUTABLE_CACHE, 'public, max-age=31536000, immutable');
        assert.equal(aws.item.imageVersion, 'v1');
        assert.equal(aws.item.imageWidth, 1600);
        assert.equal(aws.item.imageHeight, 1200);
        assert.equal(aws.item.pendingUpload, undefined);
        assert.ok(aws.item.updatedAt);
        assert.deepEqual(aws.invalidations, []);
    });

    it('copies the uploader metadata of the original onto every variant', async () => {
        aws.item = {pendingUpload: {version: 'v1', state: 'processing'}};
        aws.objects.set(original('v1'), img);
        aws.metadata.set(original('v1'), {uploader: 'user-1'});

        await aws.processor().processOriginal(original('v1'));

        for (const key of variants('v1')) assert.deepEqual(aws.puts.get(key)?.Metadata, {uploader: 'user-1'});
    });

    it('replace: promotes the new version, deletes older originals + variants and invalidates their CDN paths', async () => {
        aws.item = {imageVersion: 'v1', imageWidth: 1600, imageHeight: 1200, pendingUpload: {version: 'v2', state: 'processing'}};
        for (const key of [original('v1'), original('v2', 'png'), ...variants('v1')]) aws.objects.set(key, img);

        await aws.processor().processOriginal(original('v2', 'png'));

        assert.equal(aws.item.imageVersion, 'v2');
        assert.deepEqual(aws.keys(), [original('v2', 'png'), ...variants('v2')].sort());
        assert.deepEqual(aws.invalidations, [[
            `/featured/resized/480/${ID}/v1.webp`,
            `/featured/resized/960/${ID}/v1.webp`,
            `/featured/resized/1600/${ID}/v1.webp`,
        ]]);
    });

    it('bad file: marks the pending upload failed with a reason and leaves the live image untouched', async () => {
        aws.item = {imageVersion: 'v1', imageWidth: 1600, imageHeight: 1200, pendingUpload: {version: 'v2', state: 'processing'}};
        aws.objects.set(original('v1'), img);
        for (const key of variants('v1')) aws.objects.set(key, img);
        aws.objects.set(original('v2'), Buffer.from('not an image'));

        await aws.processor().processOriginal(original('v2'));

        assert.deepEqual(aws.item.pendingUpload, {version: 'v2', state: 'failed', reason: 'notAnImage'});
        assert.equal(aws.item.imageVersion, 'v1');
        assert.deepEqual(aws.keys(), [original('v1'), original('v2'), ...variants('v1')].sort());
        assert.deepEqual(aws.invalidations, []);
    });

    it('too small: failed with reason tooSmall', async () => {
        aws.item = {pendingUpload: {version: 'v1', state: 'processing'}};
        aws.objects.set(original('v1'), await jpeg(1000, 800));
        await aws.processor().processOriginal(original('v1'));
        assert.deepEqual(aws.item.pendingUpload, {version: 'v1', state: 'failed', reason: 'tooSmall'});
        assert.equal(aws.item.imageVersion, undefined);
    });

    it('race: entry deleted while resizing -> removes the variants it just wrote, no error', async () => {
        aws.item = {pendingUpload: {version: 'v1', state: 'processing'}};
        aws.objects.set(original('v1'), img);
        aws.beforePromote = () => { aws.item = undefined; };

        await aws.processor().processOriginal(original('v1'));

        assert.deepEqual(aws.keys(), [original('v1')]);
    });

    it('race: upload replaced while resizing -> removes its variants, new pending upload untouched', async () => {
        aws.item = {pendingUpload: {version: 'v1', state: 'processing'}};
        aws.objects.set(original('v1'), img);
        aws.beforePromote = () => { aws.item!.pendingUpload = {version: 'v2', state: 'processing'}; };

        await aws.processor().processOriginal(original('v1'));

        assert.deepEqual(aws.keys(), [original('v1')]);
        assert.deepEqual(aws.item.pendingUpload, {version: 'v2', state: 'processing'});
        assert.equal(aws.item.imageVersion, undefined);
    });

    it('race: a concurrent invocation of the same version already made it live -> keeps the variants', async () => {
        aws.item = {pendingUpload: {version: 'v1', state: 'processing'}};
        aws.objects.set(original('v1'), img);
        aws.beforePromote = () => { aws.item = {imageVersion: 'v1', imageWidth: 1600, imageHeight: 1200}; };

        await aws.processor().processOriginal(original('v1'));

        assert.deepEqual(aws.keys(), [original('v1'), ...variants('v1')].sort());
    });

    it('race: a newer upload arrives before old versions are cleaned up -> its original is kept, older ones go', async () => {
        aws.item = {pendingUpload: {version: 'v1', state: 'processing'}};
        aws.objects.set(original('v0'), img);
        aws.objects.set(original('v1'), img);
        aws.afterPromote = () => {
            aws.item!.pendingUpload = {version: 'v2', state: 'processing'};
            aws.objects.set(original('v2'), img);
        };

        await aws.processor().processOriginal(original('v1'));

        assert.deepEqual(aws.keys(), [original('v1'), original('v2'), ...variants('v1')].sort());
        assert.deepEqual(aws.item.pendingUpload, {version: 'v2', state: 'processing'});
        assert.equal(aws.item.imageVersion, 'v1');
    });

    it('stale event (pending upload is a newer version): does nothing', async () => {
        aws.item = {imageVersion: 'v1', pendingUpload: {version: 'v3', state: 'processing'}};
        aws.objects.set(original('v2'), img);

        await aws.processor().processOriginal(original('v2'));

        assert.deepEqual(aws.keys(), [original('v2')]);
        assert.deepEqual(aws.item.pendingUpload, {version: 'v3', state: 'processing'});
    });

    it('retry after promotion: only finishes removing older versions', async () => {
        aws.item = {imageVersion: 'v2', imageWidth: 1600, imageHeight: 1200};
        for (const key of [original('v1'), original('v2'), ...variants('v1'), ...variants('v2')]) aws.objects.set(key, img);

        await aws.processor().processOriginal(original('v2'));

        assert.deepEqual(aws.keys(), [original('v2'), ...variants('v2')].sort());
        assert.equal(aws.invalidations.length, 1);
        assert.equal(aws.puts.size, 0, 'nothing is re-encoded');
    });

    it('entry missing: deletes the orphaned original', async () => {
        aws.objects.set(original('v1'), img);
        await aws.processor().processOriginal(original('v1'));
        assert.deepEqual(aws.keys(), []);
    });

    it('loop guard: ignores variants and unrelated keys without touching anything', async () => {
        aws.item = {pendingUpload: {version: 'v1', state: 'processing'}};
        const before = JSON.stringify(aws.item);
        for (const key of [variants('v1')[0], 'screenshots/abc.jpg', 'featured/originals/x']) {
            await aws.processor().processOriginal(key);
        }
        assert.equal(JSON.stringify(aws.item), before);
        assert.equal(aws.puts.size, 0);
    });

    it('infrastructure errors propagate (so EventBridge retries) and do not mark the upload failed', async () => {
        aws.item = {pendingUpload: {version: 'v1', state: 'processing'}};
        aws.objects.set(original('v1'), img);
        aws.getObjectError = new Error('S3 unavailable');

        await assert.rejects(aws.processor().processOriginal(original('v1')), /S3 unavailable/);
        assert.deepEqual(aws.item.pendingUpload, {version: 'v1', state: 'processing'});
    });
});
