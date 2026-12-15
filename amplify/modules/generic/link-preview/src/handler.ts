import type {LambdaFunctionURLEvent} from 'aws-lambda';
import {createDocumentClient, createDynamo} from '#shared/dynamo';
import {reportError, withSentry} from '#shared/sentry';
import {createLinkPreview} from './core';

const dynamo = createDynamo(createDocumentClient());
const site = process.env.SITE_ORIGIN!;
const get = (table: string) => (id: string) => dynamo.get(table, {id}, {consistent: false});

const render = createLinkPreview({
    lookup: {
        tip: get(process.env.TIP_TABLE!),
        store: get(process.env.STORE_TABLE!),
        news: get(process.env.NEWS_TABLE!),
        // Profile is keyed by userId; the URL has the username, so it is read through the username index (the profile page does the same).
        profile: async (username) => (await dynamo.query(process.env.PROFILE_TABLE!, {index: 'profilesByUsername', key: {username}, limit: 1}))[0],
    },
    async fetchTemplate() {
        const response = await fetch(`${site}/index.html`, {signal: AbortSignal.timeout(3000)});
        if (!response.ok) throw new Error(`index.html answered ${response.status}`);
        return response.text();
    },
    origins: {site, cdn: process.env.CDN_ORIGIN!},
    report: reportError,
});

/** Amplify Hosting proxies `/tips/<id>`, `/stores/<id>`, `/news/<id>` and `/profile/<username>` here (a 200 rewrite). */
export const handler = withSentry(async (event: LambdaFunctionURLEvent) => {
    try {
        return await render(event.rawPath);
    }
    catch (error) {
        // No index.html to serve at all (cold start and the site did not answer).
        reportError(error, {step: 'render', path: event.rawPath});
        return {statusCode: 502, headers: {'content-type': 'text/plain; charset=utf-8'}, body: 'Probeer het zo nog eens.'};
    }
});
