import {CloudFrontClient} from '@aws-sdk/client-cloudfront';
import {S3Client} from '@aws-sdk/client-s3';
import type {DynamoDBStreamEvent} from 'aws-lambda';
import puppeteer from 'puppeteer-core';
import {createDocumentClient} from '../../../../generic/shared/dynamo';
import {withForbiddenLogging} from '../../../../generic/shared/forbidden';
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
    // CloudFront is a global service: its API endpoint lives in us-east-1.
    cloudfront: new CloudFrontClient({region: 'us-east-1'}),
    distributionId: process.env.CDN_DISTRIBUTION_ID!,
    capture,
});

/**
 * Four callers: the Store table stream (INSERT), the AppSync mutations (`retakeStoreScreenshot`, `removeStoreScreenshot`,
 * `allowStoreScreenshot`: Amplify hands a custom mutation's Lambda `{fieldName, arguments, identity}`), the feedback Lambda
 * (`{arguments: {storeId}}` = a retake after a website change; `{operation: 'purge', storeId}` = delete the file and purge
 * the CDN after a confirmed screenshot report, the flag having been written by its own transaction).
 */
type DirectEvent = {
    fieldName?: string;
    operation?: string;
    storeId?: string;
    identity?: unknown;
    arguments?: { storeId?: string; reason?: string };
};

const rawHandler = async (event: DynamoDBStreamEvent | DirectEvent): Promise<void | boolean> => {
    if ('Records' in event) {
        return service.handleStream(event);
    }
    if (event.operation === 'purge' && event.storeId) {
        await service.purgeFile(event.storeId);
        return true;
    }
    if (event.fieldName === 'removeStoreScreenshot') {
        return service.removeScreenshot(event.identity, event.arguments?.storeId, event.arguments?.reason);
    }
    if (event.fieldName === 'allowStoreScreenshot') {
        return service.allowScreenshot(event.identity, event.arguments?.storeId);
    }
    return service.handleAppSyncRetake(event.arguments!.storeId!);
};

export const handler = withSentry(withForbiddenLogging('storeScreenshot', rawHandler));
