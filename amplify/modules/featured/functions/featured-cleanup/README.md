# featured-cleanup

- **Called by**
  - the frontend, through the `removeFeaturedCosplay` mutation (Admin and Moderator)
- **Sending data to**
  - S3: deletes the entry's objects under `featured/`
  - CloudFront: invalidation
  - the FeaturedCosplay table: row deleted last
- **Why:** a failed run can simply be retried; the id is checked before it becomes part of a prefix.

## IAM permissions

| IAM action | Resource | Why |
| --- | --- | --- |
| `s3:DeleteObject` | Storage bucket `featured/*` objects | `deleteKeys` (`DeleteObjects`) removes the original and every resized variant of the entry. |
| `s3:ListBucket` | Storage bucket, only when `s3:prefix` matches `featured/*` | `listKeys` (`ListObjectsV2`) finds the objects under the entry's prefixes. |
| `cloudfront:CreateInvalidation` | The CDN distribution | `CreateInvalidationCommand` purges the variant paths after the objects are gone (added in `backend.ts`). |
| `dynamodb:GetItem` (`grantReadWriteData`) | FeaturedCosplay table and `/index/*` | `dynamo.get` checks the entry exists. |
| `dynamodb:Query` (`grantReadWriteData`) | FeaturedCosplay table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:Scan` (`grantReadWriteData`) | FeaturedCosplay table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:BatchGetItem` (`grantReadWriteData`) | FeaturedCosplay table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:ConditionCheckItem` (`grantReadWriteData`) | FeaturedCosplay table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:DescribeTable` (`grantReadWriteData`) | FeaturedCosplay table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:GetRecords` (`grantReadWriteData`) | FeaturedCosplay table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:GetShardIterator` (`grantReadWriteData`) | FeaturedCosplay table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:DeleteItem` (`grantReadWriteData`) | FeaturedCosplay table and `/index/*` | `dynamo.delete` removes the row last. The grant is wider than the code needs (only get and delete are used). |
| `dynamodb:PutItem` (`grantReadWriteData`) | FeaturedCosplay table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:UpdateItem` (`grantReadWriteData`) | FeaturedCosplay table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:BatchWriteItem` (`grantReadWriteData`) | FeaturedCosplay table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
