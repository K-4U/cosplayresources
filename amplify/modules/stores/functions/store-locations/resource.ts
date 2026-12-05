import {RemovalPolicy, Stack} from 'aws-cdk-lib';
import {AttributeType, BillingMode, Table} from 'aws-cdk-lib/aws-dynamodb';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '../../../generic/AmplifyModule';
import {storeLocationsFn} from './fn';

export {storeLocationsFn};

/**
 * Backs the seven shop-address mutations (addLocation, reviewLocation, removeLocation, removeSuggestion, flagLocation,
 * resolveFlag, removeStoreLocations): the only write path to Location, LocationSuggestion and LocationFlag.
 */
export const storeLocations = defineModule({
    name: 'storeLocations',
    resource: storeLocationsFn,
    notifies: true,
    postInit(backend) {
        const lambda = backend.storeLocations.resources.lambda;
        const tables = backend.data.resources.tables;

        // Reads and writes the three location tables, including their secondary indexes (query by storeId).
        for (const [model, envName] of [
            ['Location', 'LOCATION_TABLE'],
            ['LocationSuggestion', 'LOCATION_SUGGESTION_TABLE'],
            ['LocationFlag', 'LOCATION_FLAG_TABLE'],
        ] as const) {
            tables[model].grantReadWriteData(lambda);
            lambda.addToRolePolicy(new PolicyStatement({
                actions: ['dynamodb:Query'],
                resources: [`${tables[model].tableArn}/index/*`],
            }));
            lambda.addEnvironment(envName, tables[model].tableName);
        }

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
            removalPolicy: RemovalPolicy.DESTROY, // counters live for an hour or two
        });
        counters.grant(lambda, 'dynamodb:UpdateItem');
        lambda.addEnvironment('RATE_LIMIT_TABLE', counters.tableName);
    },
});
