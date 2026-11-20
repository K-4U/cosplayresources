import {DynamoDBClient} from '@aws-sdk/client-dynamodb';
import {CloudFrontClient} from '@aws-sdk/client-cloudfront';
import {S3Client} from '@aws-sdk/client-s3';
import type {EventBridgeEvent} from 'aws-lambda';
import {captureException, withSentry} from '../../shared/sentry';
import {createProcessor} from './processor';
import type {Sharp} from './resize';

/**
 * Triggered by EventBridge ("Object Created" on the storage bucket, prefix featured/originals/).
 * Not an S3 notification / defineStorage trigger on purpose: those create storage <-> function stack cycles.
 *
 * sharp comes from a Lambda layer (amplify/layers/sharp, built by scripts/build-sharp-layer.mjs). The absolute-path
 * dynamic import hides it from esbuild, same trick as store-screenshot does for chromium.
 */
const _dynImport = new Function('path', 'return import(path)');
const {default: sharp} = await _dynImport('/opt/nodejs/node_modules/sharp/lib/index.js') as { default: Sharp };

const BUCKET_NAME = process.env.BUCKET_NAME!;

const processor = createProcessor({
    s3: new S3Client({}),
    dynamo: new DynamoDBClient({}),
    // CloudFront is a global service: its API endpoint lives in us-east-1.
    cloudfront: new CloudFrontClient({region: 'us-east-1'}),
    sharp,
    bucketName: BUCKET_NAME,
    table: process.env.FEATURED_TABLE!,
    distributionId: process.env.CDN_DISTRIBUTION_ID!,
});

type S3ObjectCreated = EventBridgeEvent<'Object Created', { bucket: { name: string }; object: { key: string; size?: number } }>;

const rawHandler = async (event: S3ObjectCreated): Promise<void> => {
    const bucket = event.detail?.bucket?.name;
    const key = event.detail?.object?.key;
    if (!key || bucket !== BUCKET_NAME) {
        console.log(`Ignoring event for bucket ${bucket}, key ${key}`);
        return;
    }
    try {
        await processor.processOriginal(key);
    } catch (err) {
        // Infrastructure errors: report and rethrow so EventBridge retries (async invoke, 2 retries).
        // If all retries fail the pending upload stays 'processing' and the UI shows "taking longer than expected".
        captureException(err, {handler: 'resize-featured-image', key});
        console.error(`Failed to process ${key}`, err);
        throw err;
    }
};

export const handler = withSentry(rawHandler);
