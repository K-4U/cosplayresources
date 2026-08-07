import {defineBackend} from '@aws-amplify/backend';
import {Aspects, IAspect, Stack} from 'aws-cdk-lib';
import {Function as LambdaFunction} from 'aws-cdk-lib/aws-lambda';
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
import {checkAvailability} from './functions/check-availability/resource';
import {linkFederatedAccount} from './functions/link-federated-account/resource';
import {notifyPasswordChanged} from './functions/notify-password-changed/resource';
import {setInitialPassword} from './functions/set-initial-password/resource';
import {fetchUrlMetadata} from './functions/fetch-url-metadata/resource';
import {CustomCdn} from './custom/cdn';
import {configureDataSeeding} from './custom-seed/resource';
import {AUTH_CUSTOM_DOMAIN, OAUTH_CALLBACK_URLS, OAUTH_LOGOUT_URLS} from './shared/config';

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

const modules: AmplifyModule[] = [auth, data, storage, postAuthentication, postConfirmation, preSignUp, defineAuthChallenge, createAuthChallenge, verifyAuthChallengeResponse, customMessage, cleanupUnfinishedSignups, storeScreenshot, setUserGroup, logAuditEvent, checkAvailability, fetchUrlMetadata, linkFederatedAccount, setInitialPassword, notifyPasswordChanged];

// Populate the global registry so getModule() works in postInit callbacks and elsewhere.
registerModules(modules);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const backend = defineBackend(Object.fromEntries(modules.map(m => [m.name, m.resource])) as any);

for (const mod of modules) mod.postInit?.(backend);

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
    lambda.addEnvironment('NODE_OPTIONS', '--enable-source-maps');
}

// Place the CDN construct inside the storage stack — it only depends on the bucket,
// so no cross-stack reference is needed and no circular dependency can form.
const cdnConstruct = new CustomCdn(
    Stack.of(backend.storage.resources.bucket),
  'CustomCdn',
    {bucket: backend.storage.resources.bucket}
);

// Expose the CloudFront domain in amplify_outputs.json so the frontend can use it
// directly in dev/sandbox (no custom domain setup required).
backend.addOutput({
    custom: {
        cdnDomain: cdnConstruct.distributionDomainName,
    },
});

// On main, override the Cognito OAuth domain in amplify_outputs.json to use the
// custom domain. Without this, the Amplify SDK still sends users to the default
// *.amazoncognito.com endpoint even though the custom domain is active in Cognito.
if (process.env.AWS_BRANCH === 'main') {
    backend.addOutput({
        auth: {
            oauth: {
                domain: AUTH_CUSTOM_DOMAIN,
                identity_providers: ['GOOGLE'],
                scopes: ['openid', 'profile', 'email'],
                redirect_sign_in_uri: OAUTH_CALLBACK_URLS,
                redirect_sign_out_uri: OAUTH_LOGOUT_URLS,
                response_type: 'code',
            },
        },
    });
}

// Apply 1-week log retention to every Lambda function across all stacks.
const app = Stack.of(backend.auth.resources.userPool).node.root;
Aspects.of(app).add(new LambdaLogRetention());

configureDataSeeding(backend);

// Re-export getModule so callers can import it from either location.
export {getModule};
