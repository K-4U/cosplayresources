# store-screenshot

- **Called by**
  - the Store table stream (INSERT only)
  - the frontend, through `retakeStoreScreenshot` (Moderator + Admin)
  - the frontend, through `removeStoreScreenshot` (Moderator + Admin)
  - the frontend, through `allowStoreScreenshot` (Moderator + Admin)
  - the `feedback` Lambda: a retake when a suggested website is accepted
  - the `feedback` Lambda: `{operation: 'purge', storeId}` after a confirmed `screenshot` report
- **Sending data to**
  - S3: `screenshots/<storeId>.jpg`, taken with headless Chromium from the layer; deleted on removal
  - CloudFront: an invalidation of that path on removal
  - the Store table: `screenshotKey` on success, `screenshotFailedAt` on failure, `screenshotRemovedAt` / `screenshotRemovedReason` / `lastModifiedBy` when staff remove or allow it
- **Removed screenshot:** while `screenshotRemovedAt` is set no capture is stored (retake returns `false`, the stream and a running capture refuse); `allowStoreScreenshot` clears it and takes a new one.
- **Why:** the store cards show a page preview without the visitor's browser loading the shop's site.

## IAM permissions

| IAM action | Resource | Why |
| --- | --- | --- |
| `dynamodb:GetRecords` | Store table stream | Explicit `addToRolePolicy` for the `EventSourceMapping` (INSERT filter, batch size 1) on the `live` alias: Lambda polls new stores. |
| `dynamodb:GetShardIterator` | Store table stream | Explicit `addToRolePolicy` for the `EventSourceMapping` (INSERT filter, batch size 1) on the `live` alias: Lambda polls new stores. |
| `dynamodb:DescribeStream` | Store table stream | Explicit `addToRolePolicy` for the `EventSourceMapping` (INSERT filter, batch size 1) on the `live` alias: Lambda polls new stores. |
| `dynamodb:ListStreams` | Store table stream | Explicit `addToRolePolicy` for the `EventSourceMapping` (INSERT filter, batch size 1) on the `live` alias: Lambda polls new stores. |
| `s3:PutObject` (`grantPut`) | Storage bucket, all objects | `PutObjectCommand` writes `screenshots/<storeId>.jpg`. Grant is bucket-wide, not limited to `screenshots/*`. |
| `s3:PutObjectLegalHold` (`grantPut`) | Storage bucket, all objects | Part of `grantPut`; the handler does not call it |
| `s3:PutObjectRetention` (`grantPut`) | Storage bucket, all objects | Part of `grantPut`; the handler does not call it |
| `s3:PutObjectTagging` (`grantPut`) | Storage bucket, all objects | Part of `grantPut`; the handler does not call it |
| `s3:PutObjectVersionTagging` (`grantPut`) | Storage bucket, all objects | Part of `grantPut`; the handler does not call it |
| `s3:Abort*` (`grantPut`) | Storage bucket, all objects | Part of `grantPut`; the handler does not call it |
| `dynamodb:GetItem` (`grantReadWriteData`) | Store table and `/index/*` | `dynamo.get` reads the store's `url`. |
| `dynamodb:Query` (`grantReadWriteData`) | Store table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:Scan` (`grantReadWriteData`) | Store table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:BatchGetItem` (`grantReadWriteData`) | Store table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:ConditionCheckItem` (`grantReadWriteData`) | Store table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:DescribeTable` (`grantReadWriteData`) | Store table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:GetRecords` (`grantReadWriteData`) | Store table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:GetShardIterator` (`grantReadWriteData`) | Store table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `s3:DeleteObject` (`bucket.grantDelete`) | Storage bucket, all objects | `DeleteObjectCommand` removes `screenshots/<storeId>.jpg` when staff remove a screenshot. Grant is bucket-wide, not limited to `screenshots/*`. |
| `cloudfront:CreateInvalidation` | The CDN distribution | Added in `amplify/backend.ts` (with `CDN_DISTRIBUTION_ID`) after the CDN exists: the removed image is purged from the edge. |
| `dynamodb:UpdateItem` (`grantReadWriteData`) | Store table and `/index/*` | `dynamo.update` sets `screenshotKey` or `screenshotFailedAt` (conditional on the row existing). |
| `dynamodb:PutItem` (`grantReadWriteData`) | Store table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:DeleteItem` (`grantReadWriteData`) | Store table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:BatchWriteItem` (`grantReadWriteData`) | Store table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |

Invoked by the feedback Lambda through its `grantInvoke` (an identity policy on the feedback role, not here).
