import {defineFunction} from '@aws-amplify/backend';
import {AmplifyDynamoDbTableWrapper} from '@aws-amplify/data-construct';
import {CfnResource, Stack} from 'aws-cdk-lib';
import {StreamViewType} from 'aws-cdk-lib/aws-dynamodb';
import {EventSourceMapping, FilterCriteria, FilterRule, StartingPosition} from 'aws-cdk-lib/aws-lambda';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {type AmplifyModule} from '../../AmplifyModule';

type FunctionResource = ReturnType<typeof defineFunction>;

export const storeScreenshot: AmplifyModule<FunctionResource> = {
    name: 'storeScreenshot',
    resource: defineFunction({
        name: 'store-screenshot',
        timeoutSeconds: 120,
        memoryMB: 2048,
        runtime: 20,
        resourceGroupName: 'data',
    }),
    postInit(backend) {
        const lambda = backend.storeScreenshot.resources.lambda;
        const storeTable = backend.data.resources.tables['Store'];
        const bucket = backend.storage.resources.bucket;

        // Amplify Gen 2 tables are Custom::AmplifyDynamoDBTable resources managed
        // by the data construct. Use AmplifyDynamoDbTableWrapper to configure them.
        const storeTableResource = backend.data.node
            .findAll()
            .find(
                (c): c is CfnResource =>
                    c instanceof CfnResource &&
                    AmplifyDynamoDbTableWrapper.isAmplifyDynamoDbTableResource(c) &&
                    c.node.path.includes('Store'),
            );
        if (!storeTableResource) {
            throw new Error('Could not find Custom::AmplifyDynamoDBTable resource for Store');
        }

        const tableWrapper = new AmplifyDynamoDbTableWrapper(storeTableResource);
        tableWrapper.streamSpecification = {streamViewType: StreamViewType.NEW_AND_OLD_IMAGES};


        // Stream ARN is exposed as 'TableStreamArn' on the custom resource
        // (the handler returns LatestStreamArn from DynamoDB DescribeTable under this key)
        const streamArn = storeTableResource.getAtt('TableStreamArn').toString();

        new EventSourceMapping(Stack.of(lambda), 'StoreScreenshotStreamMappingV2', {
            target: lambda,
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
};
