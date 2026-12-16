import {AmplifyDynamoDbTableWrapper} from '@aws-amplify/data-construct';
import {CfnResource, Stack} from 'aws-cdk-lib';
import {StreamViewType} from 'aws-cdk-lib/aws-dynamodb';
import {
    Alias,
    Code,
    EventSourceMapping,
    FilterCriteria,
    FilterRule,
    LayerVersion,
    Runtime,
    StartingPosition
} from 'aws-cdk-lib/aws-lambda';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '../../../generic/AmplifyModule';
import {join} from 'path';
import {fileURLToPath} from 'url';
import {storeScreenshotFn} from './fn';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

export {storeScreenshotFn};

export const storeScreenshot = defineModule({
    name: 'storeScreenshot',
    resource: storeScreenshotFn,
    postInit(backend) {
        const lambda = backend.storeScreenshot.resources.lambda;
        const storeTable = backend.data.resources.tables['Store'];
        const bucket = backend.storage.resources.bucket;

        const chromiumLayer = new LayerVersion(Stack.of(lambda), 'ChromiumLayer', {
            code: Code.fromAsset(join(__dirname, '../../../generic/layers/chromium-v133.0.0-layer.zip')),
            compatibleRuntimes: [Runtime.NODEJS_22_X],
            description: '@sparticuz/chromium v133.0.0',
        });
        lambda.addLayers(chromiumLayer);

        const version = lambda.currentVersion;
        const alias = new Alias(Stack.of(lambda), 'StoreScreenshotLive', {
            aliasName: 'live',
            version,
        });

        const storeTableResource = backend.data.node
            .findAll()
            .find(
                (c: CfnResource): c is CfnResource =>
                    c instanceof CfnResource &&
                    AmplifyDynamoDbTableWrapper.isAmplifyDynamoDbTableResource(c) &&
                    c.node.path.split('/').includes('Store'),
            );
        if (!storeTableResource) {
            throw new Error('Could not find Custom::AmplifyDynamoDBTable resource for Store');
        }

        const tableWrapper = new AmplifyDynamoDbTableWrapper(storeTableResource);
        tableWrapper.streamSpecification = {streamViewType: StreamViewType.NEW_AND_OLD_IMAGES};

        const streamArn = storeTableResource.getAtt('TableStreamArn').toString();

        new EventSourceMapping(Stack.of(lambda), 'StoreScreenshotStreamMappingV2', {
            target: alias,
            eventSourceArn: streamArn,
            startingPosition: StartingPosition.LATEST,
            batchSize: 1,
            filters: [
                FilterCriteria.filter({
                    eventName: FilterRule.isEqual('INSERT'),
                }),
            ],
        });

        lambda.addToRolePolicy(new PolicyStatement({
            actions: [
                'dynamodb:GetRecords',
                'dynamodb:GetShardIterator',
                'dynamodb:DescribeStream',
                'dynamodb:ListStreams',
            ],
            resources: [streamArn],
        }));

        // The CDN's distribution id and cloudfront:CreateInvalidation are added in amplify/backend.ts after CustomCdn exists.
        bucket.grantPut(lambda);
        bucket.grantDelete(lambda);
        storeTable.grantReadWriteData(lambda);

        lambda.addEnvironment('BUCKET_NAME', bucket.bucketName);
        lambda.addEnvironment('STORE_TABLE', storeTable.tableName);
    },
});
