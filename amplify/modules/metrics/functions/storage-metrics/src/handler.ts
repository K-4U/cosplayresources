import {HeadObjectCommand, ListObjectsV2Command, S3Client} from '@aws-sdk/client-s3';
import {createDocumentClient, createDynamo} from '#shared/dynamo';
import {STORAGE_CURRENT_PK, STORAGE_DAY_PK} from '#shared/metric-counters';
import {MEMBER_OWNED_PREFIXES, UPLOADER_METADATA_KEY} from '#shared/member-keys';
import {withSentry} from '#shared/sentry';
import {buildStorageReport} from './storage';
import type {S3Object} from './storage';

const s3 = new S3Client({});
const dynamo = createDynamo(createDocumentClient());

async function listAll(bucket: string): Promise<S3Object[]> {
    const objects: S3Object[] = [];
    let token: string | undefined;
    do {
        const page = await s3.send(new ListObjectsV2Command({Bucket: bucket, ContinuationToken: token}));
        for (const object of page.Contents ?? []) {
            if (object.Key && !object.Key.endsWith('/')) {
                objects.push({key: object.Key, size: object.Size ?? 0, lastModified: object.LastModified?.toISOString()});
            }
        }
        token = page.NextContinuationToken;
    } while (token);
    return objects;
}

const HEAD_CONCURRENCY = 20;

/** Reads who uploaded each file (S3 user metadata; the listing does not return it). A failed read just leaves the file unattributed. */
async function addUploaders(bucket: string, objects: S3Object[]): Promise<void> {
    const wanted = objects.filter(object => object.key.startsWith('featured/') || MEMBER_OWNED_PREFIXES.some(prefix => object.key.startsWith(prefix)));
    for (let i = 0; i < wanted.length; i += HEAD_CONCURRENCY) {
        await Promise.all(wanted.slice(i, i + HEAD_CONCURRENCY).map(async object => {
            try {
                const head = await s3.send(new HeadObjectCommand({Bucket: bucket, Key: object.key}));
                object.uploader = head.Metadata?.[UPLOADER_METADATA_KEY];
            } catch (error) {
                console.warn(`HeadObject failed for ${object.key}`, error);
            }
        }));
    }
}

/** Daily: counts the whole bucket, keeps today's totals forever and the current per-member / per-tip breakdown. */
const rawHandler = async () => {
    const metricsTable = process.env.METRICS_TABLE!;
    const bucket = process.env.BUCKET_NAME!;
    const [objects, tips, tipDrafts, profiles] = await Promise.all([
        listAll(bucket).then(async listed => {
            await addUploaders(bucket, listed);
            return listed;
        }),
        dynamo.scan(process.env.TIP_TABLE!, {projection: ['id', 'title', 'owner', 'published', 'deletedAt', 'imageKeys']}),
        // A soft-deleted draft no longer holds files (they are removed with it).
        dynamo.scan(process.env.DRAFT_TABLE!, {where: {entityType: 'Tip'}, projection: ['entityId', 'owner', 'assetKeys', 'deletedAt']})
            .then(rows => rows.filter(row => !row.deletedAt)),
        dynamo.scan(process.env.PROFILE_TABLE!, {projection: ['userId', 'nickname', 'username', 'profilePic']}),
    ]);
    const {today, ...report} = buildStorageReport({now: new Date(), objects, tips, tipDrafts, profiles});

    await dynamo.put(metricsTable, {pk: STORAGE_DAY_PK, sk: today.day, ...today});
    await dynamo.put(metricsTable, {pk: STORAGE_CURRENT_PK, sk: 'report', report: JSON.stringify(report)});
};

export const handler = withSentry(rawHandler);
