import {FunctionUrlAuthType} from 'aws-cdk-lib/aws-lambda';
import {defineModule} from '../AmplifyModule';
import {CDN_CUSTOM_DOMAIN, SITE_ORIGIN} from '../shared/config';
import type {RewriteRule} from '../hosting/hosting-rewrites';
import {linkPreviewFn} from './fn';

export {linkPreviewFn};

/** Tables the previews are read from (never written), and the env var each name goes in. */
const SOURCE_TABLES = {
    Tip: 'TIP_TABLE',
    Store: 'STORE_TABLE',
    NewsItem: 'NEWS_TABLE',
    Profile: 'PROFILE_TABLE',
} as const;

/**
 * Link previews for shared detail pages. Exists on every branch, but only production routes traffic to it: the Amplify
 * Hosting rewrite rules are app-wide, so `backend.ts` adds the proxy rules (`linkPreviewRewrites`) on `main` only.
 */
export const linkPreview = defineModule({
    name: 'linkPreview',
    resource: linkPreviewFn,
    postInit(backend) {
        const lambda = backend.linkPreview.resources.lambda;
        for (const [model, envName] of Object.entries(SOURCE_TABLES)) {
            const table = backend.data.resources.tables[model];
            table.grantReadData(lambda);
            lambda.addEnvironment(envName, table.tableName);
        }
        lambda.addEnvironment('SITE_ORIGIN', SITE_ORIGIN);
        lambda.addEnvironment('CDN_ORIGIN', `https://${CDN_CUSTOM_DOMAIN}`);
    },
});

/**
 * The Hosting rewrite rules that proxy the four detail routes to the Lambda (a 200 rewrite to an HTTPS URL is a reverse
 * proxy: the browser keeps its URL). Creates the Function URL; public on purpose, it only shows what the pages show.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function linkPreviewRewrites(backend: any): RewriteRule[] {
    const url = backend.linkPreview.resources.lambda.addFunctionUrl({authType: FunctionUrlAuthType.NONE}).url; // ends in '/'
    return [
        {source: '/tips/<id>', target: `${url}tips/<id>`, status: '200'},
        {source: '/stores/<id>', target: `${url}stores/<id>`, status: '200'},
        {source: '/news/<id>', target: `${url}news/<id>`, status: '200'},
        {source: '/profile/<username>', target: `${url}profile/<username>`, status: '200'},
    ];
}
