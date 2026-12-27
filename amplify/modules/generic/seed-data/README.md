# seed-data

- **Called by**
  - a person, from the Lambda console (Test tab, any event such as `{}`)
  - a person, through `aws lambda invoke`
- **Sending data to**
  - the StoreTagCategory table: upserts the rows of `amplify/modules/featured/seed/data/StoreTagCategory.json` by `id`
  - the StoreTag table: upserts the rows of `amplify/modules/featured/seed/data/StoreTag.json` by `id`
  - the TipTagCategory table: upserts the rows of `amplify/modules/featured/seed/data/TipTagCategory.json` by `id`
  - the TipTag table: upserts the rows of `amplify/modules/featured/seed/data/TipTag.json` by `id`
- **Who can run it:** only an IAM principal allowed to invoke the function. No schedule, no API route.
- **Upsert:** a missing row is created; an existing row that differs is set back to the seed's `name`, `slug`, `color`, `categoryId` and `sortOrder` (`createdAt` is kept). Rows that are not in the seed files are never touched and nothing is deleted. Answers the counts per model (`created`, `updated`, `unchanged`). Running it twice changes nothing.
- **Why:** the app used to seed tags from the browser on every page load (`seedCategories`, gone), which created duplicates whenever a read failed. `FeaturedCosplay` is demo content and is not seeded here.

## IAM permissions

Granted in `resource.ts` (`grantReadWriteData`), on top of the CloudWatch Logs execution role.

| IAM action | Resource | Why |
| --- | --- | --- |
| `dynamodb:GetItem` | the four tag tables | `dynamo.get` by id, to see whether the seed row exists and whether it differs. |
| `dynamodb:PutItem` | the four tag tables | creates a missing seed row. |
| `dynamodb:UpdateItem` | the four tag tables | sets a changed seed row back to the seed values. |
| `dynamodb:Query` (`grantReadWriteData`) | Same four tables and their `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:Scan` (`grantReadWriteData`) | Same four tables and their `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:BatchGetItem` (`grantReadWriteData`) | Same four tables and their `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:BatchWriteItem` (`grantReadWriteData`) | Same four tables and their `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:DeleteItem` (`grantReadWriteData`) | Same four tables and their `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:ConditionCheckItem` (`grantReadWriteData`) | Same four tables and their `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:DescribeTable` (`grantReadWriteData`) | Same four tables and their `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:GetRecords` (`grantReadWriteData`) | Same four tables and their `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:GetShardIterator` (`grantReadWriteData`) | Same four tables and their `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
