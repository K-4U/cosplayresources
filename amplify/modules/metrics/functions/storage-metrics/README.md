# storage-metrics

- **Called by**
  - an EventBridge schedule, once a day
- **Sending data to**
  - the MetricsTable: daily storage totals kept for good, plus the current per-member / per-tip report
- **Why:** S3 has no per-member or per-tip usage view; this lists the bucket and maps member folders and tip images to people and tips.

## IAM permissions

| IAM action | Resource | Why |
| --- | --- | --- |
| `s3:ListBucket` | Storage bucket | Lists every key with its size. |
| `s3:GetObject` | `profile-pics/*`, `public/tips/images/*`, `featured/*` | `HeadObjectCommand` reads the `uploader` metadata of each file. The content is never read. |
| `dynamodb:PutItem` | MetricsTable | Writes the daily snapshot and the current report. |
| `dynamodb:Scan` (`grantReadData`) | Tip, Draft, Profile tables and their `/index/*` | `dynamo.scan` maps image keys to tips and folders to members. |
| `dynamodb:GetItem` (`grantReadData`) | Tip, Draft, Profile tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:Query` (`grantReadData`) | Tip, Draft, Profile tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:BatchGetItem` (`grantReadData`) | Tip, Draft, Profile tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:ConditionCheckItem` (`grantReadData`) | Tip, Draft, Profile tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:DescribeTable` (`grantReadData`) | Tip, Draft, Profile tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:GetRecords` (`grantReadData`) | Tip, Draft, Profile tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:GetShardIterator` (`grantReadData`) | Tip, Draft, Profile tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
