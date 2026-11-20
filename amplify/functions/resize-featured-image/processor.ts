import {ConditionalCheckFailedException, GetItemCommand, UpdateItemCommand} from '@aws-sdk/client-dynamodb';
import type {DynamoDBClient} from '@aws-sdk/client-dynamodb';
import {CreateInvalidationCommand} from '@aws-sdk/client-cloudfront';
import type {CloudFrontClient} from '@aws-sdk/client-cloudfront';
import {GetObjectCommand, PutObjectCommand} from '@aws-sdk/client-s3';
import type {S3Client} from '@aws-sdk/client-s3';
import {deleteKeys, listKeys} from '../../shared/s3-keys';
import {
    VARIANT_WIDTHS,
    originalsPrefix,
    parseOriginalKey,
    resizedPrefix,
    variantKey,
    variantPaths,
    versionOfKey,
} from '../../shared/featured-keys';
import {processImage} from './resize';
import type {FailureReason, Sharp} from './resize';

export const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';

export interface ProcessorDeps {
    s3: Pick<S3Client, 'send'>;
    dynamo: Pick<DynamoDBClient, 'send'>;
    cloudfront: Pick<CloudFrontClient, 'send'>;
    sharp: Sharp;
    bucketName: string;
    table: string;
    distributionId: string;
}

/**
 * Orchestration of one uploaded original: validate, write variants, promote the pending upload, clean up old
 * versions. Dependencies are injected so the race handling is unit-testable without AWS (see processor.test.ts).
 * Infrastructure errors propagate (the handler lets EventBridge retry); bad input is recorded on the entry instead.
 */
export function createProcessor(deps: ProcessorDeps) {
    const {s3, dynamo, cloudfront, sharp, bucketName, table, distributionId} = deps;

    async function getEntry(id: string) {
        const res = await dynamo.send(new GetItemCommand({
            TableName: table,
            Key: {id: {S: id}},
            ConsistentRead: true,
        }));
        return res.Item;
    }

    /** Marks the pending upload as failed. Leaves the live image untouched; no-op when the pending upload moved on. */
    async function markFailed(id: string, version: string, reason: FailureReason): Promise<void> {
        try {
            await dynamo.send(new UpdateItemCommand({
                TableName: table,
                Key: {id: {S: id}},
                UpdateExpression: 'SET #pu.#state = :failed, #pu.#reason = :reason, #updatedAt = :now',
                ConditionExpression: 'attribute_exists(#id) AND #pu.#version = :v',
                ExpressionAttributeNames: {
                    '#id': 'id',
                    '#pu': 'pendingUpload',
                    '#state': 'state',
                    '#reason': 'reason',
                    '#version': 'version',
                    '#updatedAt': 'updatedAt',
                },
                ExpressionAttributeValues: {
                    ':failed': {S: 'failed'},
                    ':reason': {S: reason},
                    ':v': {S: version},
                    ':now': {S: new Date().toISOString()},
                },
            }));
        } catch (err) {
            if (err instanceof ConditionalCheckFailedException) {
                console.log(`Entry ${id}: pending upload ${version} no longer current, not marking failed`);
                return;
            }
            throw err;
        }
    }

    /**
     * Promotes the pending upload to the live image and clears it, in ONE conditional update.
     * Returns false when the entry vanished or the pending upload is no longer this version.
     */
    async function promote(id: string, version: string, width: number, height: number): Promise<boolean> {
        try {
            await dynamo.send(new UpdateItemCommand({
                TableName: table,
                Key: {id: {S: id}},
                UpdateExpression: 'SET #imageVersion = :v, #imageWidth = :w, #imageHeight = :h, #updatedAt = :now REMOVE #pu',
                ConditionExpression: 'attribute_exists(#id) AND #pu.#version = :v',
                ExpressionAttributeNames: {
                    '#id': 'id',
                    '#pu': 'pendingUpload',
                    '#version': 'version',
                    '#imageVersion': 'imageVersion',
                    '#imageWidth': 'imageWidth',
                    '#imageHeight': 'imageHeight',
                    '#updatedAt': 'updatedAt',
                },
                ExpressionAttributeValues: {
                    ':v': {S: version},
                    ':w': {N: String(width)},
                    ':h': {N: String(height)},
                    ':now': {S: new Date().toISOString()},
                },
            }));
            return true;
        } catch (err) {
            if (err instanceof ConditionalCheckFailedException) return false;
            throw err;
        }
    }

    /**
     * Deletes every object of other versions under the entry (originals + variants) and invalidates the CDN paths of
     * the removed variants. Idempotent: safe to run again after a partial failure.
     */
    async function removeOlderVersions(id: string, currentVersion: string): Promise<void> {
        const originals = await listKeys(s3, bucketName, originalsPrefix(id));
        const variants: string[] = [];
        for (const width of VARIANT_WIDTHS) {
            variants.push(...await listKeys(s3, bucketName, resizedPrefix(width, id)));
        }

        // A newer upload may already be in flight (its pendingUpload is written BEFORE its original is uploaded, so
        // re-reading the entry AFTER listing sees every version that was listed): never delete that one.
        const inFlightVersion = (await getEntry(id))?.pendingUpload?.M?.version?.S;
        const isStale = (version: string | null) => version !== currentVersion && version !== inFlightVersion;

        const staleKeys: string[] = [];
        const staleVariantVersions = new Set<string>();

        for (const key of originals) {
            if (isStale(versionOfKey(key))) staleKeys.push(key);
        }
        for (const key of variants) {
            const v = versionOfKey(key);
            if (isStale(v)) {
                staleKeys.push(key);
                if (v) staleVariantVersions.add(v);
            }
        }

        if (staleKeys.length === 0) return;
        await deleteKeys(s3, bucketName, staleKeys);
        console.log(`Entry ${id}: removed ${staleKeys.length} object(s) of older versions`);

        if (staleVariantVersions.size > 0) {
            const paths = [...staleVariantVersions].flatMap(v => variantPaths(id, v));
            await cloudfront.send(new CreateInvalidationCommand({
                DistributionId: distributionId,
                InvalidationBatch: {
                    CallerReference: `featured-resize-${id}-${currentVersion}-${Date.now()}`,
                    Paths: {Quantity: paths.length, Items: paths},
                },
            }));
        }
    }

    async function readOriginal(key: string): Promise<Buffer> {
        const res = await s3.send(new GetObjectCommand({Bucket: bucketName, Key: key}));
        if (!res.Body) throw new Error(`Empty body for ${key}`);
        return Buffer.from(await res.Body.transformToByteArray());
    }

    async function processOriginal(key: string): Promise<void> {
        // Loop guard: only originals are ever processed (variants live under featured/resized/).
        const parsed = parseOriginalKey(key);
        if (!parsed) {
            console.log(`Ignoring key that is not a featured original: ${key}`);
            return;
        }
        const {id, version} = parsed;

        const entry = await getEntry(id);
        if (!entry) {
            // Entry was removed before/while the upload finished: do not leave an orphan behind.
            console.log(`Entry ${id} does not exist, deleting orphaned original ${key}`);
            await deleteKeys(s3, bucketName, [key]);
            return;
        }

        const pendingVersion = entry.pendingUpload?.M?.version?.S;
        if (pendingVersion !== version) {
            if (entry.imageVersion?.S === version) {
                // Already promoted (retry after a partial failure): only finish the cleanup.
                await removeOlderVersions(id, version);
            } else {
                console.log(`Entry ${id}: upload ${version} is stale (pending: ${pendingVersion ?? 'none'}), skipping`);
            }
            return;
        }

        const result = await processImage(sharp, await readOriginal(key));

        if (result.status === 'rejected') {
            console.log(`Entry ${id}: upload ${version} rejected (${result.reason})`);
            await markFailed(id, version, result.reason);
            return;
        }

        // Deterministic keys: re-running overwrites with identical content.
        await Promise.all(result.variants.map(variant => s3.send(new PutObjectCommand({
            Bucket: bucketName,
            Key: variantKey(variant.width, id, version),
            Body: variant.body,
            ContentType: 'image/webp',
            CacheControl: IMMUTABLE_CACHE,
        }))));

        const promoted = await promote(id, version, result.imageWidth, result.imageHeight);
        if (!promoted) {
            // Entry deleted or upload replaced while we were resizing. Remove what we wrote, unless a concurrent
            // invocation for the same version won the race and made it live.
            const current = await getEntry(id);
            if (current?.imageVersion?.S === version) {
                await removeOlderVersions(id, version);
                return;
            }
            console.log(`Entry ${id}: upload ${version} superseded during processing, removing its variants`);
            await deleteKeys(s3, bucketName, VARIANT_WIDTHS.map(width => variantKey(width, id, version)));
            return;
        }

        await removeOlderVersions(id, version);
    }

    return {processOriginal};
}
