import {CreateInvalidationCommand} from '@aws-sdk/client-cloudfront';
import type {CloudFrontClient} from '@aws-sdk/client-cloudfront';
import type {S3Client} from '@aws-sdk/client-s3';
import {randomUUID} from 'crypto';
import {createDynamo} from '../../../../generic/shared/dynamo';
import type {DocumentSender} from '../../../../generic/shared/dynamo';
import {callerGroups} from '../../../../generic/shared/caller';
import {ForbiddenError} from '../../../../generic/shared/forbidden';
import {deleteKeys, listKeys} from '../../../s3-keys';
import {VARIANT_WIDTHS, isSafeToken, originalsPrefix, resizedPrefix, variantPaths} from '../../../featured-keys';

export const ALLOWED_GROUPS = ['Admin', 'Moderator'];

export interface CleanupDeps {
    s3: Pick<S3Client, 'send'>;
    dynamo: DocumentSender;
    cloudfront: Pick<CloudFrontClient, 'send'>;
    bucketName: string;
    table: string;
    distributionId: string;
}

export {callerGroups};

/**
 * removeFeaturedCosplay(id): purges all S3 objects of the entry, invalidates the CDN, then deletes the row LAST
 * so a failed run can simply be retried (the row still exists => the admin UI still shows it). Idempotent.
 */
export function createCleanup(deps: CleanupDeps) {
    const {s3, cloudfront, bucketName, table, distributionId} = deps;
    const dynamo = createDynamo(deps.dynamo);

    return async function removeFeaturedCosplay(identity: unknown, id: unknown): Promise<boolean> {
        if (!callerGroups(identity).some(group => ALLOWED_GROUPS.includes(group))) {
            throw new ForbiddenError('Unauthorized', {
                reason: 'not_moderator',
                ...(typeof id === 'string' ? {targetId: id.slice(0, 128)} : {}),
            });
        }
        // The id becomes part of S3 prefixes we delete recursively: never accept anything but a plain token.
        if (!isSafeToken(id)) throw new Error('Invalid id');

        const existing = await dynamo.get(table, {id});
        if (!existing) console.log(`Featured entry ${id} not found, purging any leftover objects`);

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

        await dynamo.delete(table, {id});

        return true;
    };
}
