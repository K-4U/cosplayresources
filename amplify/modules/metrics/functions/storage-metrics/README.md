# storage-metrics

- **Called by** an EventBridge schedule, once a day.
- **Sending data to** the MetricsTable (daily storage totals kept for good, plus the current per-member / per-tip report).
- **Why:** S3 has no per-member or per-tip usage view; this lists the bucket and maps member folders and tip images to people and tips.

## IAM permissions

| IAM action | Resource | Why |
| --- | --- | --- |
| `s3:ListBucket` | Storage bucket | Lists every key with its size. |
| `s3:GetObject` | `profile-pics/*`, `public/tips/images/*`, `featured/*` | `HeadObjectCommand` reads the `uploader` metadata of each file. The content is never read. |
| `dynamodb:PutItem` | MetricsTable | Writes the daily snapshot and the current report. |
| `grantReadData` | Tip, Draft, Profile tables | `dynamo.scan` maps image keys to tips and folders to members. |
