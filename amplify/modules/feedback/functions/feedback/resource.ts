import {RemovalPolicy, Stack} from 'aws-cdk-lib';
import {AttributeType, BillingMode, Table} from 'aws-cdk-lib/aws-dynamodb';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '../../../generic/AmplifyModule';
import {feedbackFn} from './fn';

export {feedbackFn};

/**
 * Backs the report and suggested-edit operations (reportTarget, suggestEdit, decideReport, decideSuggestion,
 * reopenStore, unpublishStore, dismissFeedback, targetFeedback, reviewQueue): the only write path to Report and
 * Suggestion, and (through the Store adapter) to the `closedAt` / `websiteDownAt` / `unpublished*` fields of Store.
 * A module that takes reports or suggestions gets its table access here and an adapter in `targets/`.
 */
export const feedback = defineModule({
    name: 'feedback',
    resource: feedbackFn,
    notifies: true,
    postInit(backend) {
        const lambda = backend.feedback.resources.lambda;
        const tables = backend.data.resources.tables;

        // Reads and writes the two feedback tables, including their secondary indexes (query by targetId).
        for (const [model, envName] of [
            ['Report', 'REPORT_TABLE'],
            ['Suggestion', 'SUGGESTION_TABLE'],
        ] as const) {
            tables[model].grantReadWriteData(lambda);
            lambda.addToRolePolicy(new PolicyStatement({
                actions: ['dynamodb:Query'],
                resources: [`${tables[model].tableArn}/index/*`],
            }));
            lambda.addEnvironment(envName, tables[model].tableName);
        }

        // An accepted suggestion writes the live store and patches the owner's draft; the audit table only gets new rows.
        tables['Store'].grantReadWriteData(lambda);
        tables['Draft'].grantReadWriteData(lambda);
        tables['AuditLog'].grantWriteData(lambda);
        lambda.addEnvironment('STORE_TABLE', tables['Store'].tableName);
        lambda.addEnvironment('DRAFT_TABLE', tables['Draft'].tableName);
        lambda.addEnvironment('AUDIT_TABLE', tables['AuditLog'].tableName);

        // A new website: the favicon comes from the metadata Lambda, the screenshot from the screenshot Lambda.
        const metadata = backend.fetchUrlMetadata.resources.lambda;
        const screenshot = backend.storeScreenshot.resources.lambda;
        metadata.grantInvoke(lambda);
        screenshot.grantInvoke(lambda);
        lambda.addEnvironment('FETCH_URL_METADATA_FUNCTION', metadata.functionName);
        lambda.addEnvironment('STORE_SCREENSHOT_FUNCTION', screenshot.functionName);

        // Send counters: one row per user per hour, removed by TTL. Not an Amplify model on purpose (same idea as
        // StoreLocationsRateLimit): nothing but this Lambda touches it.
        const counters = new Table(Stack.of(lambda), 'FeedbackRateLimit', {
            partitionKey: {name: 'pk', type: AttributeType.STRING},
            billingMode: BillingMode.PAY_PER_REQUEST,
            timeToLiveAttribute: 'expiresAt',
            removalPolicy: RemovalPolicy.DESTROY, // counters live for an hour or two
        });
        counters.grant(lambda, 'dynamodb:UpdateItem');
        lambda.addEnvironment('RATE_LIMIT_TABLE', counters.tableName);
    },
});
