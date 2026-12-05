import {defineModule} from '../../../generic/AmplifyModule';
import {grantFeaturedBucketAccess} from '../../featured-s3-access';
import {featuredCleanupFn} from './fn';

export {featuredCleanupFn};

/**
 * Backs the `removeFeaturedCosplay` mutation. CDN_DISTRIBUTION_ID and the cloudfront:CreateInvalidation policy
 * are added in amplify/backend.ts right after CustomCdn is created.
 */
export const featuredCleanup = defineModule({
    name: 'featuredCleanup',
    resource: featuredCleanupFn,
    postInit(backend) {
        const lambda = backend.featuredCleanup.resources.lambda;
        const bucket = backend.storage.resources.bucket;
        const table = backend.data.resources.tables['FeaturedCosplay'];

        // Only lists and deletes the entry's objects: featured/ only.
        grantFeaturedBucketAccess(lambda, bucket, ['s3:DeleteObject']);
        table.grantReadWriteData(lambda);

        lambda.addEnvironment('BUCKET_NAME', bucket.bucketName);
        lambda.addEnvironment('FEATURED_TABLE', table.tableName);
    },
});
