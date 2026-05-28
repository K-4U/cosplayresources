import {DynamoDBClient, UpdateItemCommand} from '@aws-sdk/client-dynamodb';
import {PutObjectCommand, S3Client} from '@aws-sdk/client-s3';
import {unmarshall} from '@aws-sdk/util-dynamodb';
import type {DynamoDBRecord, DynamoDBStreamEvent} from 'aws-lambda';
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';

const s3 = new S3Client({});
const dynamo = new DynamoDBClient({});

const BUCKET_NAME = process.env.BUCKET_NAME!;
const STORE_TABLE = process.env.STORE_TABLE!;

async function screenshotStore(record: DynamoDBRecord): Promise<void> {
    if (record.eventName !== 'INSERT' || !record.dynamodb?.NewImage) return;

    const store = unmarshall(record.dynamodb.NewImage as Record<string, import('@aws-sdk/util-dynamodb').AttributeValue>);
    const {id, url} = store as { id: string; url?: string };

    if (!id || !url) {
        console.log(`Skipping record ${id}: no URL`);
        return;
    }

    console.log(`Taking screenshot of ${url} for store ${id}`);

    const browser = await puppeteer.launch({
        args: chromium.args,
        defaultViewport: {width: 1280, height: 720},
        executablePath: await chromium.executablePath(),
        headless: chromium.headless,
    });

    let screenshot: Buffer;

    try {
        const page = await browser.newPage();
        await page.setViewport({width: 1280, height: 720});
        await page.setUserAgent('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36');

        try {
            await page.goto(url, {waitUntil: 'networkidle2', timeout: 20_000});
        } catch {
            await page.goto(url, {waitUntil: 'domcontentloaded', timeout: 10_000});
        }

        screenshot = (await page.screenshot({type: 'jpeg', quality: 80})) as Buffer;
    } finally {
        await browser.close();
    }

    const key = `screenshots/${id}.jpg`;

    await s3.send(new PutObjectCommand({
        Bucket: BUCKET_NAME,
        Key: key,
        Body: screenshot,
        ContentType: 'image/jpeg',
    }));

    console.log(`Uploaded screenshot to s3://${BUCKET_NAME}/${key}`);

    await dynamo.send(new UpdateItemCommand({
        TableName: STORE_TABLE,
        Key: {id: {S: id}},
        UpdateExpression: 'SET screenshotKey = :k',
        ExpressionAttributeValues: {':k': {S: key}},
    }));

    console.log(`Updated screenshotKey for store ${id}`);
}

export const handler = async (event: DynamoDBStreamEvent): Promise<void> => {
    for (const record of event.Records) {
        try {
            await screenshotStore(record);
        } catch (err) {
            // Log but don't rethrow — prevent stream position from being held back
            console.error(`Failed to screenshot store:`, err);
        }
    }
};
