import {RemovalPolicy} from 'aws-cdk-lib';
import {AttributeType, BillingMode, Table} from 'aws-cdk-lib/aws-dynamodb';
import {Stack} from 'aws-cdk-lib';
import {defineModule} from '../AmplifyModule';
import {searchFn} from './fn';

export {searchFn};

/** Data tables the search index is built from, and the env var the Python handler reads each name from. */
const SOURCE_TABLES = {
    Tip: 'TIP_TABLE',
    Store: 'STORE_TABLE',
    NewsItem: 'NEWS_TABLE',
    Profile: 'PROFILE_TABLE',
    TipTag: 'TIP_TAG_TABLE',
    StoreTag: 'STORE_TAG_TABLE',
    Location: 'LOCATION_TABLE_NAME',
} as const;

/** Backs the `search` query: reads the content tables (never writes them) and counts searches per user / IP. */
export const search = defineModule({
    name: 'search',
    resource: searchFn,
    postInit(backend) {
        const lambda = backend.search.resources.lambda;

        for (const [model, envName] of Object.entries(SOURCE_TABLES)) {
            const table = backend.data.resources.tables[model];
            table.grantReadData(lambda);
            lambda.addEnvironment(envName, table.tableName);
        }

        // Rate-limit counters (amplify/modules/generic/search/src/search_core/ratelimit.py): one row per user/IP per minute,
        // removed by TTL. Not an Amplify model on purpose: nothing but this Lambda touches it, so it needs no
        // schema, no API rules and no entry in the schema-auth policy test.
        const counters = new Table(Stack.of(lambda), 'SearchRateLimit', {
            partitionKey: {name: 'pk', type: AttributeType.STRING},
            billingMode: BillingMode.PAY_PER_REQUEST,
            timeToLiveAttribute: 'expiresAt',
            removalPolicy: RemovalPolicy.RETAIN, // counters live for minutes; but a table is never deleted by a deploy
            deletionProtection: true,
        });
        counters.grant(lambda, 'dynamodb:UpdateItem');
        lambda.addEnvironment('RATE_LIMIT_TABLE', counters.tableName);
    },
});
