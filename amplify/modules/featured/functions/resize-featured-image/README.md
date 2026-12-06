# resize-featured-image

- **Called by** EventBridge when an object is created under `featured/originals/` in the storage bucket.
- **Sending data to** S3 (resized variants, older versions deleted), CloudFront (invalidation) and the FeaturedCosplay table (pending upload promoted, or marked failed).
- Needs the sharp layer (npm run build-sharp-layer).

## IAM permissions

| IAM action | Resource | Why |
| --- | --- | --- |
| `s3:GetObject` | Storage bucket `featured/*` objects | `GetObjectCommand` reads the uploaded original to resize it. |
| `s3:PutObject` | Storage bucket `featured/*` objects | `PutObjectCommand` writes each WebP variant. |
| `s3:DeleteObject` | Storage bucket `featured/*` objects | `deleteKeys` removes older versions, or the variants of a superseded upload. |
| `s3:ListBucket` | Storage bucket, only when `s3:prefix` matches `featured/*` | `listKeys` finds the originals and variants of the entry to find stale versions. |
| `cloudfront:CreateInvalidation` | The CDN distribution | `CreateInvalidationCommand` purges the paths of removed older versions (added in `backend.ts`). |
| `dynamodb:GetItem`, `Query`, `Scan`, `BatchGetItem`, `ConditionCheckItem`, `DescribeTable`, `GetRecords`, `GetShardIterator` (`grantReadWriteData`) | FeaturedCosplay table and `/index/*` | `dynamo.get` reads the entry and its pending upload. |
| `dynamodb:PutItem`, `UpdateItem`, `DeleteItem`, `BatchWriteItem` (`grantReadWriteData`) | FeaturedCosplay table and `/index/*` | `dynamo.update` promotes the pending upload or marks it failed. |

The EventBridge rule adds a resource-based `lambda:InvokeFunction` permission for `events.amazonaws.com` on the function (not part of its role).
