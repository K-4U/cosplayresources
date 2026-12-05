import {DynamoDBClient} from '@aws-sdk/client-dynamodb';
import {InvokeCommand, LambdaClient} from '@aws-sdk/client-lambda';
import {withForbiddenLogging} from '../../shared/forbidden';
import {notifier} from '../../shared/notify';
import {withSentry} from '../../shared/sentry';
import {dispatch} from './dispatch';
import type {AmplifyFieldEvent} from './dispatch';
import {createStoreReports} from './reports';
import type {WebsiteRefresh} from './reports';

const lambda = new LambdaClient({});

/** The two sibling Lambdas that fetch a website's pictures (their AppSync-style events: `{arguments: {...}}`). */
const website: WebsiteRefresh = {
    async fetchFavicon(url) {
        const response = await lambda.send(new InvokeCommand({
            FunctionName: process.env.FETCH_URL_METADATA_FUNCTION!,
            Payload: JSON.stringify({arguments: {url}}),
        }));
        if (response.FunctionError || !response.Payload) return undefined;
        const metadata = JSON.parse(Buffer.from(response.Payload).toString('utf8')) as { faviconUrl?: string | null } | null;
        return metadata?.faviconUrl ?? undefined;
    },
    async retakeScreenshot(storeId) {
        await lambda.send(new InvokeCommand({
            FunctionName: process.env.STORE_SCREENSHOT_FUNCTION!,
            InvocationType: 'Event',
            Payload: JSON.stringify({arguments: {storeId}}),
        }));
    },
};

const reports = createStoreReports({
    dynamo: new DynamoDBClient({}),
    notifier: notifier(),
    website,
    tables: {
        store: process.env.STORE_TABLE!,
        draft: process.env.DRAFT_TABLE!,
        report: process.env.STORE_REPORT_TABLE!,
        suggestion: process.env.STORE_SUGGESTION_TABLE!,
        audit: process.env.AUDIT_TABLE!,
        rateLimit: process.env.RATE_LIMIT_TABLE!,
    },
});

/** One Lambda behind the store report, suggestion and unpublish operations (see dispatch.ts). */
const rawHandler = (event: AmplifyFieldEvent) => dispatch(reports, event);

// Expected refusals are RETURNED (`error` in the result). A refused caller throws ForbiddenError (logged to CloudWatch,
// dropped by Sentry); any other failure is thrown and reported.
export const handler = withSentry(withForbiddenLogging('storeReports', rawHandler));
