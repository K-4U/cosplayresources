import type {AttributeValue} from '@aws-sdk/client-dynamodb';
import {PutObjectCommand} from '@aws-sdk/client-s3';
import type {S3Client} from '@aws-sdk/client-s3';
import {unmarshall} from '@aws-sdk/util-dynamodb';
import type {DynamoDBRecord, DynamoDBStreamEvent} from 'aws-lambda';
import {createDynamo, ID_EXISTS} from '../../../../generic/shared/dynamo';
import type {DocumentSender} from '../../../../generic/shared/dynamo';
import {reportError} from '../../../../generic/shared/sentry';

export interface ScreenshotDeps {
    s3: Pick<S3Client, 'send'>;
    dynamo: DocumentSender;
    bucketName: string;
    table: string;
    /** Renders the page at `url` to a JPEG. Injected so the browser stays out of the unit tests. */
    capture: (url: string) => Promise<Buffer>;
}

export function createScreenshotService({s3, dynamo: client, bucketName, table, capture}: ScreenshotDeps) {
    const dynamo = createDynamo(client);

    /**
     * Flags the store so moderators can see the screenshot failed. Only a timestamp is stored (no message):
     * Store is publicly readable, and the details live in CloudWatch/Sentry. Never throws, so it can't mask the original error.
     */
    async function markScreenshotFailed(id: string): Promise<void> {
        try {
            await dynamo.update(table, {id}, {set: {screenshotFailedAt: new Date().toISOString()}, condition: ID_EXISTS});
        } catch (err) {
            reportError(err, {handler: 'store-screenshot', stage: 'flagScreenshotFailure', storeId: id});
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

        // The condition keeps a store that was deleted while the screenshot was being taken from coming back.
        await dynamo.update(table, {id}, {set: {screenshotKey: key}, remove: ['screenshotFailedAt'], condition: ID_EXISTS});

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
                const storeId = record.dynamodb?.Keys?.id?.S;
                reportError(err, {handler: 'store-screenshot', stage: 'streamRecord', storeId});
            }
        }
    }

    /** AppSync path: throws, so the caller (the moderator's retake button) sees the failure. */
    async function handleAppSyncRetake(storeId: string): Promise<boolean> {
        const store = await dynamo.get(table, {id: storeId}, {consistent: false}) as { id: string; url?: string } | undefined;

        if (!store) {
            throw new Error(`Store ${storeId} not found`);
        }

        if (!store.url) {
            throw new Error(`Store ${storeId} has no URL`);
        }

        await takeScreenshot(store.id, store.url);
        return true;
    }

    return {handleStream, handleAppSyncRetake};
}
