import assert from 'node:assert/strict';
import {afterEach, beforeEach, describe, it} from 'node:test';
import {marshall} from '@aws-sdk/util-dynamodb';
import type {DynamoDBStreamEvent} from 'aws-lambda';
import {createScreenshotService} from './screenshot';

const ID = 'store-1';
const URL_OK = 'https://shop.example';

interface Item {
    id: string;
    url?: string;
    screenshotKey?: string;
    screenshotFailedAt?: string;
}

/** In-memory S3 + DynamoDB Store table that interpret the commands the service sends. */
class FakeAws {
    items = new Map<string, Item>();
    puts: string[] = [];
    captureError: Error | undefined;
    putError: Error | undefined;

    s3 = {
        send: async (command: any) => {
            if (this.putError) throw this.putError;
            this.puts.push(command.input.Key);
            return {};
        },
    };

    dynamo = {
        send: async (command: any) => {
            const input = command.input;
            const id = input.Key.id as string;
            switch (command.constructor.name) {
                case 'GetCommand': {
                    const item = this.items.get(id);
                    return {Item: item ? structuredClone(item) : undefined};
                }
                case 'UpdateCommand': {
                    const item = this.items.get(id);
                    if (input.ConditionExpression === 'attribute_exists(id)' && !item) {
                        throw Object.assign(new Error('ConditionalCheckFailed'), {name: 'ConditionalCheckFailedException'});
                    }
                    const target = item ?? {id};
                    if (input.UpdateExpression.startsWith('SET #screenshotKey')) {
                        target.screenshotKey = input.ExpressionAttributeValues[':screenshotKey'];
                        delete target.screenshotFailedAt;
                    } else if (input.UpdateExpression.startsWith('SET #screenshotFailedAt')) {
                        target.screenshotFailedAt = input.ExpressionAttributeValues[':screenshotFailedAt'];
                    } else {
                        throw new Error(`Unexpected UpdateExpression ${input.UpdateExpression}`);
                    }
                    this.items.set(id, target);
                    return {};
                }
                default:
                    throw new Error(`Unexpected command ${command.constructor.name}`);
            }
        },
    };

    capture = async (_url: string): Promise<Buffer> => {
        if (this.captureError) throw this.captureError;
        return Buffer.from('jpeg');
    };
}

const insertEvent = (id: string, url?: string): DynamoDBStreamEvent => ({
    Records: [{
        eventName: 'INSERT',
        dynamodb: {Keys: {id: {S: id}}, NewImage: marshall({id, ...(url ? {url} : {})}) as any},
    }],
} as DynamoDBStreamEvent);

describe('store-screenshot service', () => {
    let aws: FakeAws;
    let service: ReturnType<typeof createScreenshotService>;
    const originalError = console.error;
    const originalLog = console.log;

    beforeEach(() => {
        console.error = () => {};
        console.log = () => {};
        aws = new FakeAws();
        aws.items.set(ID, {id: ID, url: URL_OK});
        service = createScreenshotService({
            s3: aws.s3 as any,
            dynamo: aws.dynamo as any,
            bucketName: 'bucket',
            table: 'Store',
            capture: aws.capture,
        });
    });

    afterEach(() => {
        console.error = originalError;
        console.log = originalLog;
    });

    it('stores the screenshot key on success and clears an earlier failure flag', async () => {
        aws.items.set(ID, {id: ID, url: URL_OK, screenshotFailedAt: '2026-01-01T00:00:00.000Z'});

        await service.handleStream(insertEvent(ID, URL_OK));

        assert.deepEqual(aws.puts, [`screenshots/${ID}.jpg`]);
        assert.equal(aws.items.get(ID)?.screenshotKey, `screenshots/${ID}.jpg`);
        assert.equal(aws.items.get(ID)?.screenshotFailedAt, undefined);
    });

    it('stream path: flags the store and does not throw when capturing fails', async () => {
        aws.captureError = new Error('navigation timeout');

        await assert.doesNotReject(service.handleStream(insertEvent(ID, URL_OK)));

        assert.ok(aws.items.get(ID)?.screenshotFailedAt, 'screenshotFailedAt should be set');
        assert.equal(aws.items.get(ID)?.screenshotKey, undefined);
    });

    it('stream path: flags the store when the S3 upload fails', async () => {
        aws.putError = new Error('AccessDenied');

        await service.handleStream(insertEvent(ID, URL_OK));

        assert.ok(aws.items.get(ID)?.screenshotFailedAt);
    });

    it('stream path: skips records without a URL and non-INSERT events', async () => {
        await service.handleStream(insertEvent(ID));
        await service.handleStream({Records: [{eventName: 'MODIFY', dynamodb: {NewImage: marshall({id: ID, url: URL_OK}) as any}}]} as DynamoDBStreamEvent);

        assert.deepEqual(aws.puts, []);
        assert.equal(aws.items.get(ID)?.screenshotFailedAt, undefined);
    });

    it('retake: rejects and flags the store when capturing fails', async () => {
        aws.captureError = new Error('navigation timeout');

        await assert.rejects(service.handleAppSyncRetake(ID), /navigation timeout/);

        assert.ok(aws.items.get(ID)?.screenshotFailedAt);
    });

    it('retake: returns true and clears the flag on success', async () => {
        aws.items.set(ID, {id: ID, url: URL_OK, screenshotFailedAt: '2026-01-01T00:00:00.000Z'});

        assert.equal(await service.handleAppSyncRetake(ID), true);

        assert.equal(aws.items.get(ID)?.screenshotFailedAt, undefined);
        assert.equal(aws.items.get(ID)?.screenshotKey, `screenshots/${ID}.jpg`);
    });

    it('retake: rejects (instead of returning false) for a missing store or a store without URL', async () => {
        await assert.rejects(service.handleAppSyncRetake('nope'), /not found/);

        aws.items.set('no-url', {id: 'no-url'});
        await assert.rejects(service.handleAppSyncRetake('no-url'), /no URL/);
    });

    it('does not recreate a store that was deleted while the screenshot was being taken', async () => {
        aws.capture = async () => {
            aws.items.delete(ID);
            return Buffer.from('jpeg');
        };
        service = createScreenshotService({s3: aws.s3 as any, dynamo: aws.dynamo as any, bucketName: 'bucket', table: 'Store', capture: aws.capture});

        await service.handleStream(insertEvent(ID, URL_OK));

        assert.equal(aws.items.has(ID), false);
    });
});
