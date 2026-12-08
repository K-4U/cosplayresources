import {RemovalPolicy, Stack} from 'aws-cdk-lib';
import {AttributeType, BillingMode, Table} from 'aws-cdk-lib/aws-dynamodb';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '#modules/generic/AmplifyModule';
import {storeLocationsFn} from './fn';

export {storeLocationsFn};

/**
 * Backs the shop-address operations an owner or a moderator does directly (lookupAddress, addLocation, removeLocation,
 * removeStoreLocations): the write path to Location besides the feedback Lambda (a suggested branch and a report on one).
 */
export const storeLocations = defineModule({
    name: 'storeLocations',
    resource: storeLocationsFn,
    postInit(backend) {
        const lambda = backend.storeLocations.resources.lambda;
        const tables = backend.data.resources.tables;

        // Reads and writes the location table, including its secondary index (query by storeId).
        tables['Location'].grantReadWriteData(lambda);
        lambda.addToRolePolicy(new PolicyStatement({
            actions: ['dynamodb:Query'],
            resources: [`${tables['Location'].tableArn}/index/*`],
        }));
        lambda.addEnvironment('LOCATION_TABLE', tables['Location'].tableName);

        // Who owns a store: read only. The audit table only gets new rows.
        tables['Store'].grantReadData(lambda);
        tables['Draft'].grantReadData(lambda);
        tables['AuditLog'].grantWriteData(lambda);
        lambda.addEnvironment('STORE_TABLE', tables['Store'].tableName);
        lambda.addEnvironment('DRAFT_TABLE', tables['Draft'].tableName);
        lambda.addEnvironment('AUDIT_TABLE', tables['AuditLog'].tableName);

        // addLocation counters: one row per user per hour, removed by TTL. Not an Amplify model on purpose (same idea as
        // SearchRateLimit in the search function): nothing but this Lambda touches it.
        const counters = new Table(Stack.of(lambda), 'StoreLocationsRateLimit', {
            partitionKey: {name: 'pk', type: AttributeType.STRING},
            billingMode: BillingMode.PAY_PER_REQUEST,
            timeToLiveAttribute: 'expiresAt',
            removalPolicy: RemovalPolicy.RETAIN, // counters live for an hour or two; but a table is never deleted by a deploy
            deletionProtection: true,
        });
        counters.grant(lambda, 'dynamodb:UpdateItem');
        lambda.addEnvironment('RATE_LIMIT_TABLE', counters.tableName);
    },
});
