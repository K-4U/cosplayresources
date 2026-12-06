# soft-delete-comment

- **Called by** the frontend through the `softDeleteComment` mutation (signed-in users).
- **Sending data to** the Comment table (content emptied, deleted set) and the AuditLog table (original author and text), in one DynamoDB transaction. The steps are built by `softDeleteSteps` in `amplify/modules/comments/comment-moderation.ts`, the same code the `feedback` Lambda's comment adapter runs when a moderator confirms a report with a removal.
- **Why:** the only path that can delete a comment; it is idempotent and the audit row keeps what was said.

## IAM permissions

| IAM action | Resource | Why |
| --- | --- | --- |
| `dynamodb:GetItem`, `Query`, `Scan`, `BatchGetItem`, `ConditionCheckItem`, `DescribeTable`, `GetRecords`, `GetShardIterator` (`grantReadWriteData`) | Comment table and `/index/*` | `dynamo.get` of the comment to check author and `deleted`. |
| `dynamodb:PutItem`, `UpdateItem`, `DeleteItem`, `BatchWriteItem` (`grantReadWriteData`) | Comment table and `/index/*` | The `transactWrite` Update empties the content and sets `deleted`. Authorises the transaction items. |
| `dynamodb:PutItem`, `UpdateItem`, `DeleteItem`, `BatchWriteItem`, `DescribeTable` (`grantWriteData`) | AuditLog table and `/index/*` | The same `transactWrite` Puts the audit row (original author and text). Never reads it. |
