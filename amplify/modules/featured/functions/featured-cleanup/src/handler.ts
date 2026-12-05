import {CloudFrontClient} from '@aws-sdk/client-cloudfront';
import {S3Client} from '@aws-sdk/client-s3';
import type {AppSyncResolverEvent} from 'aws-lambda';
import {createDocumentClient} from '../../../../generic/shared/dynamo';
import {withForbiddenLogging} from '../../../../generic/shared/forbidden';
import {withSentry} from '../../../../generic/shared/sentry';
import {createCleanup} from './cleanup';

const removeFeaturedCosplay = createCleanup({
    s3: new S3Client({}),
    dynamo: createDocumentClient(),
    // CloudFront is a global service: its API endpoint lives in us-east-1.
    cloudfront: new CloudFrontClient({region: 'us-east-1'}),
    bucketName: process.env.BUCKET_NAME!,
    table: process.env.FEATURED_TABLE!,
    distributionId: process.env.CDN_DISTRIBUTION_ID!,
});

const rawHandler = async (event: AppSyncResolverEvent<{ id: string }>): Promise<boolean> =>
    removeFeaturedCosplay(event.identity, event.arguments?.id);

export const handler = withSentry(withForbiddenLogging('removeFeaturedCosplay', rawHandler));
