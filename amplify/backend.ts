import {defineBackend} from '@aws-amplify/backend';
import {AmplifyDynamoDbTableWrapper} from '@aws-amplify/graphql-api-construct';
import {Aspects, CfnResource, IAspect, RemovalPolicy, Stack} from 'aws-cdk-lib';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {Function as LambdaFunction, RuntimeFamily} from 'aws-cdk-lib/aws-lambda';
import {LogRetention, RetentionDays} from 'aws-cdk-lib/aws-logs';
import type {IConstruct} from 'constructs';
import {type AmplifyModule, getModule, registerModules} from './modules/generic/AmplifyModule';
import {ApiDomain, bugReportRelayRewrites, CustomCdn, CustomRum, genericModules, HostingRewrites, linkPreviewRewrites, MigrationLedger, RUM_DOMAINS} from './modules/generic';
import {LINK_PREVIEWS_ENABLED} from './modules/generic/shared/config';
import {usersModules} from './modules/users';
import {storesModules} from './modules/stores';
import {commentsModules} from './modules/comments';
import {configureDataSeeding, featuredModules} from './modules/featured';
import {allowNotifying, notificationsModules} from './modules/notifications';
import {feedbackModules} from './modules/feedback';
import {metricsModules} from './modules/metrics';
import {auditModules} from './modules/audit';
import {limitRequestShape} from './modules/generic/requestLimits';

/** Automatically sets 1-week retention on every Lambda log group in the app.
 *  Uses LogRetention (custom resource backed) instead of LogGroup so it works
 *  on pre-existing log groups without a CloudFormation conflict. */
// backend-data hardcodes allowDestructiveGraphqlSchemaUpdates=true; with it the table manager deletes and recreates a table on a
// key schema change (and, in sandbox, on any GSI change). Forcing it to false makes those deploys throw instead of wiping data.
class DisallowDestructiveTableUpdates implements IAspect {
    visit(node: IConstruct): void {
        if (AmplifyDynamoDbTableWrapper.isAmplifyDynamoDbTableResource(node)) {
            (node as CfnResource).addPropertyOverride('allowDestructiveGraphqlSchemaUpdates', false);
        }
    }
}

class LambdaLogRetention implements IAspect {
    visit(node: IConstruct): void {
        if (node instanceof LambdaFunction && !node.node.tryFindChild('LogRetentionGroup')) {
            new LogRetention(node, 'LogRetentionGroup', {
                logGroupName: `/aws/lambda/${node.functionName}`,
                retention: RetentionDays.ONE_WEEK,
            });
        }
    }
}

// ONE import per module (`amplify/modules/<module>/index.ts`): a function is added to its own module's index, a new module is one
// import line above plus one spread here. The order only decides the order the constructs are created in.
const modules: AmplifyModule[] = [
    ...usersModules,
    ...genericModules,
    ...storesModules,
    ...commentsModules,
    ...featuredModules,
    ...notificationsModules,
    ...feedbackModules,
    ...metricsModules,
    ...auditModules,
];

// Populate the global registry so getModule() works in postInit callbacks and elsewhere.
registerModules(modules);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const backend = defineBackend(Object.fromEntries(modules.map(m => [m.name, m.resource])) as any);

for (const mod of modules) mod.postInit?.(backend);

// Producers of notifications declare `notifies: true` in their defineModule. They get the bus name and events:PutEvents here,
// AFTER every postInit: the bus is created in the notifications module's postInit, and `allowNotifying` throws before that.
for (const mod of modules) {
    if (mod.notifies) allowNotifying((backend as any)[mod.name].resources.lambda as LambdaFunction);
}

const sentryEnabled = process.env.AWS_BRANCH === 'main' ? 'true' : 'false';
const sentryEnvironment = process.env.AWS_BRANCH === 'main' ? 'production' : (process.env.AWS_BRANCH ?? 'sandbox');
const sentryRelease = process.env.AWS_COMMIT_ID ?? '';
const sentryDsn = process.env.SENTRY_DSN_BACKEND ?? '';

for (const mod of modules) {
    const lambda = (backend as any)[mod.name]?.resources?.lambda as LambdaFunction | undefined;
    if (!lambda) continue;

    lambda.addEnvironment('SENTRY_ENABLED', sentryEnabled);
    lambda.addEnvironment('SENTRY_ENVIRONMENT', sentryEnvironment);
    lambda.addEnvironment('SENTRY_RELEASE', sentryRelease);
    lambda.addEnvironment('SENTRY_DSN_BACKEND', sentryDsn);
    if (lambda.runtime.family === RuntimeFamily.NODEJS) lambda.addEnvironment('NODE_OPTIONS', '--enable-source-maps');
}

// Place the CDN construct inside the storage stack — it only depends on the bucket,
// so no cross-stack reference is needed and no circular dependency can form.
const cdnConstruct = new CustomCdn(
    Stack.of(backend.storage.resources.bucket),
  'CustomCdn',
    {bucket: backend.storage.resources.bucket}
);

// Both featured Lambdas purge CDN paths (resize: replaced versions, cleanup: removed entries).
// Wired here because the distribution only exists after CustomCdn is created.
for (const mod of featuredModules) {
    const lambda = (backend as any)[mod.name].resources.lambda as LambdaFunction;
    lambda.addEnvironment('CDN_DISTRIBUTION_ID', cdnConstruct.distribution.distributionId);
    lambda.addToRolePolicy(new PolicyStatement({
        actions: ['cloudfront:CreateInvalidation'],
        resources: [cdnConstruct.distribution.distributionArn],
    }));
}

// The store-screenshot Lambda purges the CDN when staff remove a screenshot.
{
    const lambda = backend.storeScreenshot.resources.lambda as LambdaFunction;
    lambda.addEnvironment('CDN_DISTRIBUTION_ID', cdnConstruct.distribution.distributionId);
    lambda.addToRolePolicy(new PolicyStatement({
        actions: ['cloudfront:CreateInvalidation'],
        resources: [cdnConstruct.distribution.distributionArn],
    }));
}

// What one request may ask of the API (depth, resolvers per request, rows per list for the API key): see requestLimits.ts.
limitRequestShape(backend.data.resources.cfnResources);

// Production hides its schema: a guest key can no longer list every query and mutation through introspection. A sandbox keeps
// it (tools read the schema there). Nothing in the app uses introspection.
if (process.env.AWS_BRANCH === 'main') {
    backend.data.resources.cfnResources.cfnGraphqlApi.introspectionConfig = 'DISABLED';
}

// The API answers on its own domain on main only, like Cognito's hosted UI. The frontend reads it from `custom.apiDomain`.
const apiDomain = process.env.AWS_BRANCH === 'main'
    ? new ApiDomain(Stack.of(backend.data.resources.cfnResources.cfnGraphqlApi), 'ApiDomain', {
        apiId: backend.data.resources.cfnResources.cfnGraphqlApi.attrApiId,
    }).domainName
    : undefined;

// The hosting app's rewrite rules live in code too. Hosted `main` only: a sandbox has no hosting app, and the rules are
// app-wide, so another branch would replace production's link-preview proxy with its own. Lives in the link-preview
// Lambda's stack: the rules point at its Function URL. The link-preview rules wait for LINK_PREVIEWS_ENABLED.
if (process.env.AWS_APP_ID && process.env.AWS_BRANCH === 'main') {
    new HostingRewrites(Stack.of(backend.linkPreview.resources.lambda), 'HostingRewrites', {
        appId: process.env.AWS_APP_ID,
        extraRules: [...bugReportRelayRewrites(backend), ...(LINK_PREVIEWS_ENABLED ? linkPreviewRewrites(backend) : [])],
    });
}

// Expose the CloudFront domain in amplify_outputs.json so the frontend can use it
// directly in dev/sandbox (no custom domain setup required).
// CloudWatch RUM (cookie-less analytics) exists on main only, like Sentry: no monitor, no output, no telemetry elsewhere.
// Lives in the auth stack next to the guest role it extends, so the policy needs no cross-stack reference.
const rumApplicationId = process.env.AWS_BRANCH === 'main'
    ? new CustomRum(Stack.of(backend.auth.resources.userPool), 'CustomRum', {
        name: 'cosplayresources-production',
        domains: RUM_DOMAINS,
        identityPoolId: backend.auth.resources.cfnResources.cfnIdentityPool.ref,
        guestRole: backend.auth.resources.unauthenticatedUserIamRole,
    }).applicationId
    : undefined;

backend.addOutput({
    custom: {
        cdnDomain: cdnConstruct.distributionDomainName,
        ...(apiDomain ? {apiDomain} : {}),
        ...(rumApplicationId ? {rum: {applicationId: rumApplicationId}} : {}),
    },
});

// Apply 1-week log retention to every Lambda function across all stacks.
const app = Stack.of(backend.auth.resources.userPool).node.root;
Aspects.of(app).add(new LambdaLogRetention());
Aspects.of(app).add(new DisallowDestructiveTableUpdates());

// No deploy may ever delete or replace a data table: a replacement deletes the old table and its rows. Deletion protection makes
// CloudFormation fail the deploy instead; RETAIN keeps the table when its stack or resource is removed.
for (const table of Object.values(backend.data.resources.cfnResources.amplifyDynamoDbTables) as AmplifyDynamoDbTableWrapper[]) {
    table.deletionProtectionEnabled = true;
    table.pointInTimeRecoveryEnabled = true;
    table.applyRemovalPolicy(RemovalPolicy.RETAIN);
}

// The ledger and table names of the data migrations, which amplify.yml runs after every deploy
// (amplify/modules/generic/migrations/README.md).
new MigrationLedger(backend.createStack('migrations'), 'MigrationLedger', backend.data.resources.tables);

configureDataSeeding(backend);

// Re-export getModule so callers can import it from either location.
export {getModule};
