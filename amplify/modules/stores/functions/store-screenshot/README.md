# store-screenshot

- **Called by** the Store table stream (INSERT only), the AppSync mutations `retakeStoreScreenshot`, `removeStoreScreenshot` and `allowStoreScreenshot` (Moderator + Admin), and by the feedback Lambda (a retake when a suggested website is accepted; `{operation: 'purge', storeId}` after a confirmed `screenshot` report).
- **Sending data to** S3 (`screenshots/<storeId>.jpg`, taken with headless Chromium from the layer; deleted on removal), CloudFront (an invalidation of that path on removal) and the Store table (`screenshotKey` on success, `screenshotFailedAt` on failure, `screenshotRemovedAt` / `screenshotRemovedReason` / `lastModifiedBy` when staff remove or allow it).
- **Removed screenshot:** while `screenshotRemovedAt` is set no capture is stored (retake returns `false`, the stream and a running capture refuse); `allowStoreScreenshot` clears it and takes a new one.
- **Why:** the store cards show a page preview without the visitor's browser loading the shop's site.

## IAM permissions

| IAM action | Resource | Why |
| --- | --- | --- |
| `dynamodb:GetRecords`, `GetShardIterator`, `DescribeStream`, `ListStreams` | Store table stream | Explicit `addToRolePolicy` for the `EventSourceMapping` (INSERT filter, batch size 1) on the `live` alias: Lambda polls new stores. |
| `s3:PutObject` (plus `PutObjectLegalHold`, `PutObjectRetention`, `PutObjectTagging`, `PutObjectVersionTagging`, `Abort*` from `bucket.grantPut`) | Storage bucket, all objects | `PutObjectCommand` writes `screenshots/<storeId>.jpg`. Grant is bucket-wide, not limited to `screenshots/*`. |
| `dynamodb:GetItem`, `Query`, `Scan`, `BatchGetItem`, `ConditionCheckItem`, `DescribeTable`, `GetRecords`, `GetShardIterator` (`grantReadWriteData`) | Store table and `/index/*` | `dynamo.get` reads the store's `url`. |
| `s3:DeleteObject` (`bucket.grantDelete`) | Storage bucket, all objects | `DeleteObjectCommand` removes `screenshots/<storeId>.jpg` when staff remove a screenshot. Grant is bucket-wide, not limited to `screenshots/*`. |
| `cloudfront:CreateInvalidation` | The CDN distribution | Added in `amplify/backend.ts` (with `CDN_DISTRIBUTION_ID`) after the CDN exists: the removed image is purged from the edge. |
| `dynamodb:PutItem`, `UpdateItem`, `DeleteItem`, `BatchWriteItem` (`grantReadWriteData`) | Store table and `/index/*` | `dynamo.update` sets `screenshotKey` or `screenshotFailedAt` (conditional on the row existing). |

Invoked by the feedback Lambda through its `grantInvoke` (an identity policy on the feedback role, not here).
