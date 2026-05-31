import {defineFunction} from '@aws-amplify/backend';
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
import {defineModule} from '../../AmplifyModule';
import {join} from 'path';
import {fileURLToPath} from 'url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

export const storeScreenshot = defineModule({
    name: 'storeScreenshot',
    resource: defineFunction({
        name: 'store-screenshot',
        timeoutSeconds: 120,
        memoryMB: 1024,
        runtime: 20,
        resourceGroupName: 'data',
    }),
    postInit(backend) {
        const lambda = backend.storeScreenshot.resources.lambda;
        const storeTable = backend.data.resources.tables['Store'];
        const bucket = backend.storage.resources.bucket;

        // Chromium layer — zip downloaded by `npm run postinstall` (see scripts/download-chromium-layer.mjs)
        // CDK uploads it as an asset automatically on every deploy, so no manual layer management needed.
        const chromiumLayer = new LayerVersion(Stack.of(lambda), 'ChromiumLayer', {
            code: Code.fromAsset(join(__dirname, '../../layers/chromium-v133.0.0-layer.zip')),
            compatibleRuntimes: [Runtime.NODEJS_20_X],
            description: '@sparticuz/chromium v133.0.0',
        });
        lambda.addLayers(chromiumLayer);

        // Version + alias — every deploy publishes a new immutable version;
        // the EventSourceMapping targets the alias so rollback is just a pointer update.
        const version = lambda.currentVersion;
        const alias = new Alias(Stack.of(lambda), 'StoreScreenshotLive', {
            aliasName: 'live',
            version,
        });

        // Amplify Gen 2 tables are Custom::AmplifyDynamoDBTable resources.
        const storeTableResource = backend.data.node
            .findAll()
            .find(
                (c): c is CfnResource =>
                    c instanceof CfnResource &&
                    AmplifyDynamoDbTableWrapper.isAmplifyDynamoDbTableResource(c) &&
                    // Use path-segment match so 'Store' doesn't accidentally match 'StoreTag'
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

        bucket.grantPut(lambda);
        storeTable.grantReadWriteData(lambda);

        lambda.addEnvironment('BUCKET_NAME', bucket.bucketName);
        lambda.addEnvironment('STORE_TABLE', storeTable.tableName);
    },
});
