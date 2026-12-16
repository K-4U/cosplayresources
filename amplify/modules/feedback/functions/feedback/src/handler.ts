import {InvokeCommand, LambdaClient} from '@aws-sdk/client-lambda';
import {createDocumentClient} from '#shared/dynamo';
import {withForbiddenLogging} from '#shared/forbidden';
import {notifier} from '#shared/notify';
import {withSentry} from '#shared/sentry';
import {dispatch} from './dispatch';
import type {AmplifyFieldEvent} from './dispatch';
import {createFeedback} from './core';
import {createStoreTarget} from '#modules/stores/feedback-target';
import type {WebsiteRefresh} from '#modules/stores/feedback-target';
import {createPdokGeocoder} from '#modules/stores/functions/store-locations/src/pdok';
import {createTipTarget} from '#modules/tips/feedback-target';
import {createCommentTarget} from '#modules/comments/feedback-target';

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
    async purgeScreenshot(storeId) {
        const response = await lambda.send(new InvokeCommand({
            FunctionName: process.env.STORE_SCREENSHOT_FUNCTION!,
            Payload: JSON.stringify({operation: 'purge', storeId}),
        }));
        if (response.FunctionError) throw new Error(`purge of the screenshot of store ${storeId} failed: ${response.FunctionError}`);
    },
};

const feedback = createFeedback({
    dynamo: createDocumentClient(),
    notifier: notifier(),
    tables: {
        report: process.env.REPORT_TABLE!,
        suggestion: process.env.SUGGESTION_TABLE!,
        audit: process.env.AUDIT_TABLE!,
        rateLimit: process.env.RATE_LIMIT_TABLE!,
    },
    // One adapter per module that takes reports or suggested edits: a new module adds its own here.
    adapters: [
        createStoreTarget({
            tables: {store: process.env.STORE_TABLE!, draft: process.env.DRAFT_TABLE!, location: process.env.LOCATION_TABLE!},
            website,
            geocoder: createPdokGeocoder(),
        }),
        createTipTarget({tables: {tip: process.env.TIP_TABLE!}}),
        createCommentTarget({tables: {comment: process.env.COMMENT_TABLE!, audit: process.env.AUDIT_TABLE!}}),
    ],
});

/** One Lambda behind the report, suggested-edit and store unpublish operations (see dispatch.ts). */
const rawHandler = (event: AmplifyFieldEvent) => dispatch(feedback, event);

// Expected refusals are RETURNED (`error` in the result). A refused caller throws ForbiddenError (logged to CloudWatch,
// dropped by Sentry); any other failure is thrown and reported.
export const handler = withSentry(withForbiddenLogging('feedback', rawHandler));
