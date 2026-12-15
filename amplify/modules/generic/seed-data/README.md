# seed-data

- **Called by** a person, from the Lambda console (Test tab, any event such as `{}`) or `aws lambda invoke`. No schedule, no API route: only an IAM principal allowed to invoke the function can run it.
- **Sending data to** the StoreTagCategory, StoreTag, TipTagCategory and TipTag tables: upserts the rows of `amplify/modules/featured/seed/data/{StoreTagCategory,StoreTag,TipTagCategory,TipTag}.json` by `id`. A missing row is created; an existing row that differs is set back to the seed's `name`, `slug`, `color`, `categoryId` and `sortOrder` (`createdAt` is kept). Rows that are not in the seed files are never touched and nothing is deleted. Answers the counts per model (`created`, `updated`, `unchanged`). Running it twice changes nothing.
- **Why:** the app used to seed tags from the browser on every page load (`seedCategories`, gone), which created duplicates whenever a read failed. `FeaturedCosplay` is demo content and is not seeded here.

## IAM permissions

Granted in `resource.ts` (`grantReadWriteData`), on top of the CloudWatch Logs execution role.

| IAM action | Resource | Why |
| --- | --- | --- |
| `dynamodb:GetItem` | the four tag tables | `dynamo.get` by id, to see whether the seed row exists and whether it differs. |
| `dynamodb:PutItem` | the four tag tables | creates a missing seed row. |
| `dynamodb:UpdateItem` | the four tag tables | sets a changed seed row back to the seed values. |
| `dynamodb:Query`, `Scan`, `BatchGetItem`, `BatchWriteItem`, `DeleteItem`, `ConditionCheckItem`, `DescribeTable`, `GetRecords`, `GetShardIterator` (rest of `grantReadWriteData`) | Same four tables and their `/index/*` | Part of the CDK grant; the handler does not call them. |
