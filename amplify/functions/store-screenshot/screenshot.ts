import {GetItemCommand, UpdateItemCommand} from '@aws-sdk/client-dynamodb';
import type {AttributeValue, DynamoDBClient} from '@aws-sdk/client-dynamodb';
import {PutObjectCommand} from '@aws-sdk/client-s3';
import type {S3Client} from '@aws-sdk/client-s3';
import {unmarshall} from '@aws-sdk/util-dynamodb';
import type {DynamoDBRecord, DynamoDBStreamEvent} from 'aws-lambda';
import {captureException} from '../../shared/sentry';

export interface ScreenshotDeps {
    s3: Pick<S3Client, 'send'>;
    dynamo: Pick<DynamoDBClient, 'send'>;
    bucketName: string;
    table: string;
    /** Renders the page at `url` to a JPEG. Injected so the browser stays out of the unit tests. */
    capture: (url: string) => Promise<Buffer>;
}

export function createScreenshotService({s3, dynamo, bucketName, table, capture}: ScreenshotDeps) {
    /**
     * Flags the store so moderators can see the screenshot failed. Only a timestamp is stored (no message):
     * Store is publicly readable, and the details live in CloudWatch/Sentry. Never throws, so it can't mask the original error.
     */
    async function markScreenshotFailed(id: string): Promise<void> {
        try {
            await dynamo.send(new UpdateItemCommand({
                TableName: table,
                Key: {id: {S: id}},
                UpdateExpression: 'SET screenshotFailedAt = :t',
                ConditionExpression: 'attribute_exists(id)',
                ExpressionAttributeValues: {':t': {S: new Date().toISOString()}},
            }));
        } catch (err) {
            console.error(`Could not flag screenshot failure for store ${id}:`, err);
        }
    }

    async function captureAndStore(id: string, url: string): Promise<void> {
        console.log(`Taking screenshot of ${url} for store ${id}`);

        const screenshot = await capture(url);
        const key = `screenshots/${id}.jpg`;

        await s3.send(new PutObjectCommand({
            Bucket: bucketName,
            Key: key,
            Body: screenshot,
            ContentType: 'image/jpeg',
        }));

        await dynamo.send(new UpdateItemCommand({
            TableName: table,
            Key: {id: {S: id}},
            UpdateExpression: 'SET screenshotKey = :k REMOVE screenshotFailedAt',
            // Don't resurrect a store that was deleted while the screenshot was being taken.
            ConditionExpression: 'attribute_exists(id)',
            ExpressionAttributeValues: {':k': {S: key}},
        }));

        console.log(`Updated screenshotKey for store ${id}`);
    }

    async function takeScreenshot(id: string, url: string): Promise<void> {
        try {
            await captureAndStore(id, url);
        } catch (err) {
            await markScreenshotFailed(id);
            throw err;
        }
    }

    async function handleStreamRecord(record: DynamoDBRecord): Promise<void> {
        if (record.eventName !== 'INSERT' || !record.dynamodb?.NewImage) return;

        const store = unmarshall(record.dynamodb.NewImage as Record<string, AttributeValue>);
        const {id, url} = store as { id: string; url?: string };

        if (!id || !url) {
            console.log(`Skipping record ${id}: no URL`);
            return;
        }

        await takeScreenshot(id, url);
    }

    /** Stream path: never throws. A failing record would be retried and block the stream shard. */
    async function handleStream(event: DynamoDBStreamEvent): Promise<void> {
        for (const record of event.Records) {
            try {
                await handleStreamRecord(record);
            } catch (err) {
                // console.error always reaches CloudWatch, even where Sentry is disabled (non-main branches).
                const storeId = record.dynamodb?.Keys?.id?.S;
                captureException(err, {handler: 'store-screenshot', stage: 'streamRecord', storeId});
                console.error(`Failed to screenshot store ${storeId}:`, err);
            }
        }
    }

    /** AppSync path: throws, so the caller (the moderator's retake button) sees the failure. */
    async function handleAppSyncRetake(storeId: string): Promise<boolean> {
        const res = await dynamo.send(new GetItemCommand({
            TableName: table,
            Key: {id: {S: storeId}},
        }));

        if (!res.Item) {
            throw new Error(`Store ${storeId} not found`);
        }

        const store = unmarshall(res.Item) as { id: string; url?: string };

        if (!store.url) {
            throw new Error(`Store ${storeId} has no URL`);
        }

        await takeScreenshot(store.id, store.url);
        return true;
    }

    return {handleStream, handleAppSyncRetake};
}
