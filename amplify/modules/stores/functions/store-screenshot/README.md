# store-screenshot

- **Called by** the Store table stream (INSERT only) and by the feedback Lambda when a suggested website is accepted.
- **Sending data to** S3 (`screenshots/<storeId>.jpg`, taken with headless Chromium from the layer) and the Store table (`screenshotKey` on success, `screenshotFailedAt` on failure).
- **Why:** the store cards show a page preview without the visitor's browser loading the shop's site.

## IAM permissions

| IAM action | Resource | Why |
| --- | --- | --- |
| `dynamodb:GetRecords`, `GetShardIterator`, `DescribeStream`, `ListStreams` | Store table stream | Explicit `addToRolePolicy` for the `EventSourceMapping` (INSERT filter, batch size 1) on the `live` alias: Lambda polls new stores. |
| `s3:PutObject` (plus `PutObjectLegalHold`, `PutObjectRetention`, `PutObjectTagging`, `PutObjectVersionTagging`, `Abort*` from `bucket.grantPut`) | Storage bucket, all objects | `PutObjectCommand` writes `screenshots/<storeId>.jpg`. Grant is bucket-wide, not limited to `screenshots/*`. |
| `dynamodb:GetItem`, `Query`, `Scan`, `BatchGetItem`, `ConditionCheckItem`, `DescribeTable`, `GetRecords`, `GetShardIterator` (`grantReadWriteData`) | Store table and `/index/*` | `dynamo.get` reads the store's `url`. |
| `dynamodb:PutItem`, `UpdateItem`, `DeleteItem`, `BatchWriteItem` (`grantReadWriteData`) | Store table and `/index/*` | `dynamo.update` sets `screenshotKey` or `screenshotFailedAt` (conditional on the row existing). |

Invoked by the feedback Lambda through its `grantInvoke` (an identity policy on the feedback role, not here).
