import {RemovalPolicy, Stack} from 'aws-cdk-lib';
import {AttributeType, BillingMode, Table} from 'aws-cdk-lib/aws-dynamodb';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '#modules/generic/AmplifyModule';
import {feedbackFn} from './fn';

export {feedbackFn};

/**
 * Backs the report and suggested-edit operations (reportTarget, suggestEdit, decideReport, decideSuggestion,
 * reopenStore, unpublishStore, dismissFeedback, targetFeedback, reviewQueue): the only write path to Report and
 * Suggestion, and (through the module adapters) to the `closedAt` / `websiteDownAt` / `unpublished*` fields of Store, the
 * `closedAt` / `deletedAt` of a store's branch (`Location`) and the branches an accepted suggestion adds, the
 * `published` / `unpublished*` fields of Tip and the `content` / `deleted` / `editedByModeratorAt` fields of Comment.
 * A module that takes reports or suggestions gets its table access here and an adapter in its own folder.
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
        // A confirmed report on a tip can take it offline (`published`, `unpublishedReason`); suggestions do not apply to tips.
        tables['Tip'].grantReadWriteData(lambda);
        lambda.addEnvironment('TIP_TABLE', tables['Tip'].tableName);
        // A confirmed report on a comment can remove it or replace its text (the same transaction as the audit row), and the
        // queue reads what a removed comment said from its audit row (a query by `entityId`; nothing else is ever read).
        tables['Comment'].grantReadWriteData(lambda);
        lambda.addEnvironment('COMMENT_TABLE', tables['Comment'].tableName);
        lambda.addToRolePolicy(new PolicyStatement({
            actions: ['dynamodb:Query'],
            resources: [tables['AuditLog'].tableArn, `${tables['AuditLog'].tableArn}/index/*`],
        }));
        // A confirmed branch report closes or deletes a `Location`, an accepted suggested branch adds one (queried by `storeId`).
        tables['Location'].grantReadWriteData(lambda);
        lambda.addToRolePolicy(new PolicyStatement({
            actions: ['dynamodb:Query'],
            resources: [`${tables['Location'].tableArn}/index/*`],
        }));
        lambda.addEnvironment('LOCATION_TABLE', tables['Location'].tableName);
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
            removalPolicy: RemovalPolicy.RETAIN, // counters live for an hour or two; but a table is never deleted by a deploy
            deletionProtection: true,
        });
        counters.grant(lambda, 'dynamodb:UpdateItem');
        lambda.addEnvironment('RATE_LIMIT_TABLE', counters.tableName);
    },
});
