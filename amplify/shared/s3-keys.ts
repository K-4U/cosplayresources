import {DeleteObjectsCommand, ListObjectsV2Command} from '@aws-sdk/client-s3';
import type {S3Client} from '@aws-sdk/client-s3';

/** Lists every key under a prefix (paginated). */
export async function listKeys(s3: Pick<S3Client, 'send'>, bucket: string, prefix: string): Promise<string[]> {
    const keys: string[] = [];
    let token: string | undefined;
    do {
        const page = await s3.send(new ListObjectsV2Command({Bucket: bucket, Prefix: prefix, ContinuationToken: token}));
        for (const object of page.Contents ?? []) {
            if (object.Key) keys.push(object.Key);
        }
        token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
    return keys;
}

/** Deletes keys in batches of 1000 (DeleteObjects limit). Throws when S3 reports per-key errors. */
export async function deleteKeys(s3: Pick<S3Client, 'send'>, bucket: string, keys: string[]): Promise<void> {
    for (let i = 0; i < keys.length; i += 1000) {
        const batch = keys.slice(i, i + 1000);
        const res = await s3.send(new DeleteObjectsCommand({
            Bucket: bucket,
            Delete: {Objects: batch.map(Key => ({Key})), Quiet: true},
        }));
        if (res.Errors?.length) {
            const first = res.Errors[0];
            throw new Error(`Failed to delete ${res.Errors.length} object(s), first: ${first.Key} (${first.Code}: ${first.Message})`);
        }
    }
}
