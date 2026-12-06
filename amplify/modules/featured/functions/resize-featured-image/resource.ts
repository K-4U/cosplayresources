import {Duration, Stack} from 'aws-cdk-lib';
import {Match, Rule} from 'aws-cdk-lib/aws-events';
import {LambdaFunction} from 'aws-cdk-lib/aws-events-targets';
import {Architecture, Code, LayerVersion, Runtime} from 'aws-cdk-lib/aws-lambda';
import {join} from 'path';
import {fileURLToPath} from 'url';
import {defineModule} from '#modules/generic/AmplifyModule';
import {ORIGINALS_PREFIX} from '../../featured-keys';
import {grantFeaturedBucketAccess} from '../../featured-s3-access';
import {resizeFeaturedImageFn} from './fn';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

export {resizeFeaturedImageFn};

/**
 * Operator notes
 * - Needs the sharp layer on disk before synth/deploy: `npm run build-sharp-layer` (runs on `npm install` too).
 * - The S3 trigger is an EventBridge rule, NOT a defineStorage trigger / addEventNotification: those make the
 *   storage stack depend on the function stack while the function depends on storage (cycle).
 *   Enabling EventBridge on the bucket only flips a flag on the CfnBucket; the rule lives in the function's stack.
 * - CDN_DISTRIBUTION_ID and the cloudfront:CreateInvalidation policy are added in amplify/backend.ts after CustomCdn.
 */
export const resizeFeaturedImage = defineModule({
    name: 'resizeFeaturedImage',
    resource: resizeFeaturedImageFn,
    postInit(backend) {
        const lambda = backend.resizeFeaturedImage.resources.lambda;
        const stack = Stack.of(lambda);
        const bucket = backend.storage.resources.bucket;
        const table = backend.data.resources.tables['FeaturedCosplay'];

        const sharpLayer = new LayerVersion(stack, 'SharpLayer', {
            code: Code.fromAsset(join(__dirname, '../../../generic/layers/sharp')),
            compatibleRuntimes: [Runtime.NODEJS_22_X],
            compatibleArchitectures: [Architecture.ARM_64],
            description: 'sharp 0.34.5 (linux arm64 glibc)',
        });
        lambda.addLayers(sharpLayer);

        // Send "Object Created" events of the bucket to the default event bus.
        backend.storage.resources.cfnResources.cfnBucket.notificationConfiguration = {
            eventBridgeConfiguration: {eventBridgeEnabled: true},
        };

        new Rule(stack, 'FeaturedOriginalCreatedRule', {
            description: 'Resize featured cosplay originals uploaded to featured/originals/',
            eventPattern: {
                source: ['aws.s3'],
                detailType: ['Object Created'],
                detail: {
                    bucket: {name: [bucket.bucketName]},
                    object: {key: Match.prefix(ORIGINALS_PREFIX)},
                },
            },
            targets: [new LambdaFunction(lambda, {retryAttempts: 2, maxEventAge: Duration.hours(1)})],
        });

        // Reads the original, writes the variants, deletes older versions: featured/ only.
        grantFeaturedBucketAccess(lambda, bucket, ['s3:GetObject', 's3:PutObject', 's3:DeleteObject']);
        table.grantReadWriteData(lambda);

        lambda.addEnvironment('BUCKET_NAME', bucket.bucketName);
        lambda.addEnvironment('FEATURED_TABLE', table.tableName);
    },
});
