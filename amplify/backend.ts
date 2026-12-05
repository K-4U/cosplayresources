import {defineBackend} from '@aws-amplify/backend';
import {Aspects, IAspect, Stack} from 'aws-cdk-lib';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {Function as LambdaFunction, RuntimeFamily} from 'aws-cdk-lib/aws-lambda';
import {LogRetention, RetentionDays} from 'aws-cdk-lib/aws-logs';
import type {IConstruct} from 'constructs';
import {type AmplifyModule, getModule, registerModules} from './AmplifyModule';
import {auth} from './auth/resource';
import {customMessage} from './auth/custom-message/resource';
import {data} from './data/resource';
import {storage} from './storage/resource';
import {postAuthentication} from './auth/post-authentication/resource';
import {postConfirmation} from './auth/post-confirmation/resource';
import {preSignUp} from './auth/pre-signup/resource';
import {defineAuthChallenge} from './auth/define-auth-challenge/resource';
import {createAuthChallenge} from './auth/create-auth-challenge/resource';
import {verifyAuthChallengeResponse} from './auth/verify-auth-challenge-response/resource';
import {cleanupUnfinishedSignups} from './jobs/cleanup-unfinished-signups/resource';
import {storeScreenshot} from './functions/store-screenshot/resource';
import {setUserGroup} from './functions/set-user-group/resource';
import {logAuditEvent} from './functions/log-audit-event/resource';
import {resizeFeaturedImage} from './functions/resize-featured-image/resource';
import {featuredCleanup} from './functions/featured-cleanup/resource';
import {softDeleteComment} from './functions/soft-delete-comment/resource';
import {checkAvailability} from './functions/check-availability/resource';
import {linkFederatedAccount} from './functions/link-federated-account/resource';
import {notifyPasswordChanged} from './functions/notify-password-changed/resource';
import {setInitialPassword} from './functions/set-initial-password/resource';
import {fetchUrlMetadata} from './functions/fetch-url-metadata/resource';
import {search} from './functions/search/resource';
import {storeLocations} from './functions/store-locations/resource';
import {storeReports} from './functions/store-reports/resource';
import {allowNotifying, notifications} from './functions/notifications/resource';
import {commentNotifier} from './functions/comment-notifier/resource';
import {engagementNotifier} from './functions/engagement-notifier/resource';
import {CustomCdn} from './custom/cdn';
import {CustomRum} from './custom/rum';
import {RUM_DOMAINS} from './shared/config';
import {HostingRewrites} from './custom/hosting-rewrites';
import {configureDataSeeding} from './custom-seed/resource';

/** Automatically sets 1-week retention on every Lambda log group in the app.
 *  Uses LogRetention (custom resource backed) instead of LogGroup so it works
 *  on pre-existing log groups without a CloudFormation conflict. */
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

const modules: AmplifyModule[] = [auth, data, storage, postAuthentication, postConfirmation, preSignUp, defineAuthChallenge, createAuthChallenge, verifyAuthChallengeResponse, customMessage, cleanupUnfinishedSignups, storeScreenshot, setUserGroup, logAuditEvent, checkAvailability, fetchUrlMetadata, linkFederatedAccount, setInitialPassword, notifyPasswordChanged, resizeFeaturedImage, featuredCleanup, softDeleteComment, search, storeLocations, storeReports, notifications, commentNotifier, engagementNotifier];

// Populate the global registry so getModule() works in postInit callbacks and elsewhere.
registerModules(modules);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const backend = defineBackend(Object.fromEntries(modules.map(m => [m.name, m.resource])) as any);

for (const mod of modules) mod.postInit?.(backend);

// Producers of notifications: they get the bus name and events:PutEvents (the bus lives in the notifications module).
for (const mod of [storeLocations, storeReports, commentNotifier, engagementNotifier]) allowNotifying((backend as any)[mod.name].resources.lambda as LambdaFunction);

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
for (const mod of [resizeFeaturedImage, featuredCleanup]) {
    const lambda = (backend as any)[mod.name].resources.lambda as LambdaFunction;
    lambda.addEnvironment('CDN_DISTRIBUTION_ID', cdnConstruct.distribution.distributionId);
    lambda.addToRolePolicy(new PolicyStatement({
        actions: ['cloudfront:CreateInvalidation'],
        resources: [cdnConstruct.distribution.distributionArn],
    }));
}

// The hosting app's rewrite rules live in code too (hosted builds only: a sandbox has no hosting app).
if (process.env.AWS_APP_ID) {
    new HostingRewrites(Stack.of(backend.storage.resources.bucket), 'HostingRewrites', {appId: process.env.AWS_APP_ID});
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
        ...(rumApplicationId ? {rum: {applicationId: rumApplicationId}} : {}),
    },
});

// Apply 1-week log retention to every Lambda function across all stacks.
const app = Stack.of(backend.auth.resources.userPool).node.root;
Aspects.of(app).add(new LambdaLogRetention());

configureDataSeeding(backend);

// Re-export getModule so callers can import it from either location.
export {getModule};
