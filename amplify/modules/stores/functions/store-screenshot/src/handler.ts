import {S3Client} from '@aws-sdk/client-s3';
import type {AppSyncResolverEvent, DynamoDBStreamEvent} from 'aws-lambda';
import puppeteer from 'puppeteer-core';
import {createDocumentClient} from '../../../../generic/shared/dynamo';
import {reportError, withSentry} from '../../../../generic/shared/sentry';
import {createScreenshotService} from './screenshot';

const _dynImport = new Function('path', 'return import(path)');
const {default: chromium} = await _dynImport('/opt/nodejs/node_modules/@sparticuz/chromium/build/index.js');

async function capture(url: string): Promise<Buffer> {
    const browser = await puppeteer.launch({
        args: chromium.args,
        defaultViewport: chromium.defaultViewport,
        executablePath: await chromium.executablePath(),
        headless: chromium.headless,
    });

    try {
        const page = await browser.newPage();
        await page.setUserAgent('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/133 Safari/537.36');

        try {
            await page.goto(url, {waitUntil: 'networkidle2', timeout: 20_000});
        } catch (err) {
            reportError(err, {context: 'store-screenshot.networkidle2Timeout'});
            await page.goto(url, {waitUntil: 'domcontentloaded', timeout: 10_000});
        }

        return (await page.screenshot({type: 'jpeg', quality: 80})) as Buffer;
    } finally {
        await browser.close();
    }
}

const service = createScreenshotService({
    s3: new S3Client({}),
    dynamo: createDocumentClient(),
    bucketName: process.env.BUCKET_NAME!,
    table: process.env.STORE_TABLE!,
    capture,
});

const rawHandler = async (
    event: DynamoDBStreamEvent | AppSyncResolverEvent<{ storeId: string }>,
): Promise<void | boolean> => {
    if ('Records' in event) {
        return service.handleStream(event);
    }
    return service.handleAppSyncRetake(event.arguments.storeId);
};

export const handler = withSentry(rawHandler);
