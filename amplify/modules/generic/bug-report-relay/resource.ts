import {FunctionUrlAuthType} from 'aws-cdk-lib/aws-lambda';
import {defineModule} from '../AmplifyModule';
import {BUG_REPORT_RELAY_PATH} from '#shared/config';
import type {RewriteRule} from '../hosting/hosting-rewrites';
import {bugReportRelayFn} from './fn';

/** Exists on every branch, but only production routes traffic to it (`bugReportRelayRewrites`, on `main` only). */
export const bugReportRelay = defineModule({
    name: 'bugReportRelay',
    resource: bugReportRelayFn,
    postInit(backend) {
        // The frontend's own (public) DSN: reports land in the same project as the ones sent directly.
        backend.bugReportRelay.resources.lambda.addEnvironment('FRONTEND_SENTRY_DSN', process.env.VITE_SENTRY_DSN ?? '');
    },
});

/** The Hosting rewrite rule that proxies the relay path to the Lambda. Creates the Function URL; public, like Sentry's own endpoint. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function bugReportRelayRewrites(backend: any): RewriteRule[] {
    const url = backend.bugReportRelay.resources.lambda.addFunctionUrl({authType: FunctionUrlAuthType.NONE}).url; // ends in '/'
    return [{source: BUG_REPORT_RELAY_PATH, target: url, status: '200'}];
}
