import type {Context, LambdaFunctionURLEvent} from 'aws-lambda';
import {reportError, withSentry} from '#shared/sentry';
import {createRelay} from './core';

const relay = createRelay({dsn: process.env.FRONTEND_SENTRY_DSN ?? '', fetch, report: reportError});

/** Amplify Hosting proxies `BUG_REPORT_RELAY_PATH` here (a 200 rewrite). */
export const handler = (event: LambdaFunctionURLEvent, context: Context) => {
    const {body, ...request} = event;
    const envelope = Buffer.from(body ?? '', event.isBase64Encoded ? 'base64' : 'utf8');
    // `withSentry` adds the event to our own error reports, so it gets the request without the body (name, e-mail, message).
    return withSentry(async (safe: Omit<LambdaFunctionURLEvent, 'body'>, _context: Context) => relay(safe.requestContext.http.method, envelope))(request, context);
};
