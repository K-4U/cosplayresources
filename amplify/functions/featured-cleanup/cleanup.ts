import {DeleteItemCommand, GetItemCommand} from '@aws-sdk/client-dynamodb';
import type {DynamoDBClient} from '@aws-sdk/client-dynamodb';
import {CreateInvalidationCommand} from '@aws-sdk/client-cloudfront';
import type {CloudFrontClient} from '@aws-sdk/client-cloudfront';
import type {S3Client} from '@aws-sdk/client-s3';
import {randomUUID} from 'crypto';
import {deleteKeys, listKeys} from '../../shared/s3-keys';
import {VARIANT_WIDTHS, isSafeToken, originalsPrefix, resizedPrefix, variantPaths} from '../../shared/featured-keys';

export const ALLOWED_GROUPS = ['Admin', 'Moderator'];

export interface CleanupDeps {
    s3: Pick<S3Client, 'send'>;
    dynamo: Pick<DynamoDBClient, 'send'>;
    cloudfront: Pick<CloudFrontClient, 'send'>;
    bucketName: string;
    table: string;
    distributionId: string;
}

/** Cognito groups of an AppSync caller (identity.groups, falling back to the claim). Empty for API key / IAM. */
export function callerGroups(identity: unknown): string[] {
    const cognito = identity as { groups?: string[] | null; claims?: Record<string, unknown> } | null | undefined;
    if (Array.isArray(cognito?.groups)) return cognito.groups;
    const claim = cognito?.claims?.['cognito:groups'];
    return Array.isArray(claim) ? claim.filter((g): g is string => typeof g === 'string') : [];
}

/**
 * removeFeaturedCosplay(id): purges all S3 objects of the entry, invalidates the CDN, then deletes the row LAST
 * so a failed run can simply be retried (the row still exists => the admin UI still shows it). Idempotent.
 */
export function createCleanup(deps: CleanupDeps) {
    const {s3, dynamo, cloudfront, bucketName, table, distributionId} = deps;

    return async function removeFeaturedCosplay(identity: unknown, id: unknown): Promise<boolean> {
        if (!callerGroups(identity).some(group => ALLOWED_GROUPS.includes(group))) {
            throw new Error('Unauthorized');
        }
        // The id becomes part of S3 prefixes we delete recursively: never accept anything but a plain token.
        if (!isSafeToken(id)) throw new Error('Invalid id');

        const existing = await dynamo.send(new GetItemCommand({
            TableName: table,
            Key: {id: {S: id}},
            ConsistentRead: true,
        }));
        if (!existing.Item) console.log(`Featured entry ${id} not found, purging any leftover objects`);

        const prefixes = [originalsPrefix(id), ...VARIANT_WIDTHS.map(width => resizedPrefix(width, id))];
        let deleted = 0;
        for (const prefix of prefixes) {
            const keys = await listKeys(s3, bucketName, prefix);
            await deleteKeys(s3, bucketName, keys);
            deleted += keys.length;
        }
        console.log(`Featured entry ${id}: deleted ${deleted} object(s)`);

        // Only after the objects are gone: invalidating earlier would let CloudFront re-cache them from S3.
        const paths = variantPaths(id);
        await cloudfront.send(new CreateInvalidationCommand({
            DistributionId: distributionId,
            InvalidationBatch: {
                CallerReference: `featured-remove-${id}-${randomUUID()}`,
                Paths: {Quantity: paths.length, Items: paths},
            },
        }));

        await dynamo.send(new DeleteItemCommand({
            TableName: table,
            Key: {id: {S: id}},
        }));

        return true;
    };
}
