import {Stack} from 'aws-cdk-lib';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {AwsCustomResource, AwsCustomResourcePolicy, PhysicalResourceId} from 'aws-cdk-lib/custom-resources';
import {Construct} from 'constructs';

/**
 * The COMPLETE list of the Amplify Hosting app's "Rewrites and redirects". Applying it replaces whatever is set in the
 * console, so every rule the app needs belongs here.
 *
 * - The apex domain goes to www.
 * - Single-page app: a path with no file behind it (404) is answered with /index.html. Real files are served as they are.
 *   There is deliberately NO extension-regex rewrite (the Amplify docs' `</^[^.]+$|\.(?!(css|js|...)$)([^.]+$)/>`): it
 *   rewrites every extension that is not in its list, so a self-hosted .woff2 came back as index.html.
 */
export interface RewriteRule {
    source: string;
    target: string;
    status: string;
}

export const HOSTING_REWRITES: RewriteRule[] = [
    {source: 'https://cosplayresources.nl', target: 'https://www.cosplayresources.nl', status: '302'},
    {source: '/<*>', target: '/index.html', status: '404-200'},
];

/** The complete list with `extra` rules (the link-preview proxy) placed before the single-page-app catch-all. */
export function hostingRewrites(extra: RewriteRule[] = []): RewriteRule[] {
    return [...HOSTING_REWRITES.slice(0, -1), ...extra, HOSTING_REWRITES[HOSTING_REWRITES.length - 1]];
}

/**
 * Sets the rewrite rules on the Amplify Hosting app that builds this backend. They are app-level (not per branch) and
 * Amplify Gen 2 has no code-first setting for them, so a custom resource calls `amplify:UpdateApp` on every deploy.
 *
 * Only built in the hosted `main` build (`AWS_APP_ID` is set by Amplify there, and `amplify.yml` passes it to
 * `ampx pipeline-deploy`); a sandbox has no hosting app, and the rules being app-wide, only production sets them (with
 * the link-preview proxy rules in `extraRules`). Deleting the stack leaves the rules as they are.
 */
export class HostingRewrites extends Construct {
    constructor(scope: Construct, id: string, props: { appId: string; extraRules?: RewriteRule[] }) {
        super(scope, id);

        const stack = Stack.of(this);
        const call = {
            service: 'Amplify',
            action: 'updateApp',
            parameters: {appId: props.appId, customRules: hostingRewrites(props.extraRules)},
            physicalResourceId: PhysicalResourceId.of(`hosting-rewrites-${props.appId}`),
        };

        new AwsCustomResource(this, 'UpdateApp', {
            onCreate: call,
            onUpdate: call,
            installLatestAwsSdk: false, // the SDK bundled in the Lambda runtime has the Amplify client; no npm install at deploy time
            policy: AwsCustomResourcePolicy.fromStatements([
                new PolicyStatement({
                    actions: ['amplify:UpdateApp'],
                    resources: [`arn:${stack.partition}:amplify:${stack.region}:${stack.account}:apps/${props.appId}`],
                }),
            ]),
        });
    }
}
