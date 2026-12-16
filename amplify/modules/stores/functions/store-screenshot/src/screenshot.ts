import type {AttributeValue} from '@aws-sdk/client-dynamodb';
import {CreateInvalidationCommand} from '@aws-sdk/client-cloudfront';
import type {CloudFrontClient} from '@aws-sdk/client-cloudfront';
import {DeleteObjectCommand, PutObjectCommand} from '@aws-sdk/client-s3';
import type {S3Client} from '@aws-sdk/client-s3';
import {unmarshall} from '@aws-sdk/util-dynamodb';
import type {DynamoDBRecord, DynamoDBStreamEvent} from 'aws-lambda';
import {randomUUID} from 'crypto';
import {callerGroups, callerOf} from '../../../../generic/shared/caller';
import {createDynamo, ID_EXISTS} from '../../../../generic/shared/dynamo';
import type {DocumentSender} from '../../../../generic/shared/dynamo';
import {ForbiddenError} from '../../../../generic/shared/forbidden';
import {reportError} from '../../../../generic/shared/sentry';
import {isScreenshotRemoveReason} from '../../../../../../src/modules/stores/storeOptions';

const STAFF_GROUPS = ['Admin', 'Moderator'];

export interface ScreenshotDeps {
    s3: Pick<S3Client, 'send'>;
    dynamo: DocumentSender;
    bucketName: string;
    table: string;
    /** CloudFront is global: the client talks to us-east-1. */
    cloudfront: Pick<CloudFrontClient, 'send'>;
    distributionId: string;
    /** Renders the page at `url` to a JPEG. Injected so the browser stays out of the unit tests. */
    capture: (url: string) => Promise<Buffer>;
}

export function createScreenshotService({s3, dynamo: client, bucketName, table, cloudfront, distributionId, capture}: ScreenshotDeps) {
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

        // Staff removed the screenshot while the page was being rendered: nothing may put it back.
        const current = await dynamo.get(table, {id}, {consistent: true}) as { screenshotRemovedAt?: string } | undefined;
        if (current?.screenshotRemovedAt) {
            console.log(`Store ${id} has its screenshot removed: not storing the new one`);
            return;
        }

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
        const store = await dynamo.get(table, {id: storeId}, {consistent: true}) as { id: string; url?: string } | undefined;

        if (!store) {
            throw new Error(`Store ${storeId} not found`);
        }

        if (!store.url) {
            throw new Error(`Store ${storeId} has no URL`);
        }

        // Also what a website change started by the feedback Lambda ends up in: a removed screenshot stays removed.
        if ((store as { screenshotRemovedAt?: string }).screenshotRemovedAt) {
            console.log(`Store ${storeId} has its screenshot removed: not taking a new one`);
            return false;
        }

        await takeScreenshot(store.id, store.url);
        return true;
    }

    function requireStaff(identity: unknown, storeId: unknown): void {
        if (!callerGroups(identity).some(group => STAFF_GROUPS.includes(group))) {
            throw new ForbiddenError('Unauthorized', {
                reason: 'not_moderator',
                ...(typeof storeId === 'string' ? {targetId: storeId.slice(0, 128)} : {}),
            });
        }
    }

    /** Deletes the file, then asks the CDN to forget it (earlier, the CDN would cache it again from S3). Safe to repeat. */
    async function purgeFile(storeId: string): Promise<void> {
        const key = `screenshots/${storeId}.jpg`;
        await s3.send(new DeleteObjectCommand({Bucket: bucketName, Key: key}));
        await cloudfront.send(new CreateInvalidationCommand({
            DistributionId: distributionId,
            InvalidationBatch: {
                CallerReference: `screenshot-remove-${storeId}-${randomUUID()}`,
                Paths: {Quantity: 1, Items: [`/${key}`]},
            },
        }));
    }

    /**
     * removeStoreScreenshot: the flag goes on FIRST (so a capture that is already running refuses to store its result), then the
     * file is deleted and the CDN purged. A failed delete throws and the moderator can simply repeat it (the flag is already set).
     */
    async function removeScreenshot(identity: unknown, storeId: unknown, reason: unknown): Promise<boolean> {
        requireStaff(identity, storeId);
        if (typeof storeId !== 'string' || !storeId || !isScreenshotRemoveReason(reason)) throw new Error('Invalid input');

        const store = await dynamo.get(table, {id: storeId}, {consistent: true});
        if (!store) throw new Error(`Store ${storeId} not found`);

        const timestamp = new Date().toISOString();
        const {sub} = callerOf(identity);
        await dynamo.update(table, {id: storeId}, {
            set: {screenshotRemovedAt: timestamp, screenshotRemovedReason: reason, updatedAt: timestamp, ...(sub ? {lastModifiedBy: sub} : {})},
            remove: ['screenshotKey', 'screenshotFailedAt'],
            condition: ID_EXISTS,
        });
        await purgeFile(storeId);
        return true;
    }

    /** allowStoreScreenshot: clears the flag and takes a new screenshot (when the store has a website). */
    async function allowScreenshot(identity: unknown, storeId: unknown): Promise<boolean> {
        requireStaff(identity, storeId);
        if (typeof storeId !== 'string' || !storeId) throw new Error('Invalid input');

        const store = await dynamo.get(table, {id: storeId}, {consistent: true}) as { id: string; url?: string } | undefined;
        if (!store) throw new Error(`Store ${storeId} not found`);

        const {sub} = callerOf(identity);
        await dynamo.update(table, {id: storeId}, {
            set: {updatedAt: new Date().toISOString(), ...(sub ? {lastModifiedBy: sub} : {})},
            remove: ['screenshotRemovedAt', 'screenshotRemovedReason'],
            condition: ID_EXISTS,
        });
        if (store.url) await takeScreenshot(store.id, store.url);
        return true;
    }

    return {handleStream, handleAppSyncRetake, removeScreenshot, allowScreenshot, purgeFile};
}
