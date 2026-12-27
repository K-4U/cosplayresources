# soft-delete-comment

- **Called by**
  - the frontend, through the `softDeleteComment` mutation (signed-in users)
- **Sending data to**
  - the Comment table: content emptied, `deleted` set
  - the AuditLog table: original author and text, in the same DynamoDB transaction
- **Shared steps:** `softDeleteSteps` in `amplify/modules/comments/comment-moderation.ts` builds the transaction, the same code the `feedback` Lambda's comment adapter runs when a moderator confirms a report with a removal.
- **Why:** the only path that can delete a comment; it is idempotent and the audit row keeps what was said.

## IAM permissions

| IAM action | Resource | Why |
| --- | --- | --- |
| `dynamodb:GetItem` (`grantReadWriteData`) | Comment table and `/index/*` | `dynamo.get` of the comment to check author and `deleted`. |
| `dynamodb:Query` (`grantReadWriteData`) | Comment table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:Scan` (`grantReadWriteData`) | Comment table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:BatchGetItem` (`grantReadWriteData`) | Comment table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:ConditionCheckItem` (`grantReadWriteData`) | Comment table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:DescribeTable` (`grantReadWriteData`) | Comment table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:GetRecords` (`grantReadWriteData`) | Comment table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:GetShardIterator` (`grantReadWriteData`) | Comment table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:UpdateItem` (`grantReadWriteData`) | Comment table and `/index/*` | The `transactWrite` Update empties the content and sets `deleted`. Authorises the transaction items. |
| `dynamodb:PutItem` (`grantReadWriteData`) | Comment table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:DeleteItem` (`grantReadWriteData`) | Comment table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:BatchWriteItem` (`grantReadWriteData`) | Comment table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:PutItem` (`grantWriteData`) | AuditLog table and `/index/*` | The same `transactWrite` Puts the audit row (original author and text). Never reads it. |
| `dynamodb:UpdateItem` (`grantWriteData`) | AuditLog table and `/index/*` | Part of `grantWriteData`; the handler does not call it |
| `dynamodb:DeleteItem` (`grantWriteData`) | AuditLog table and `/index/*` | Part of `grantWriteData`; the handler does not call it |
| `dynamodb:BatchWriteItem` (`grantWriteData`) | AuditLog table and `/index/*` | Part of `grantWriteData`; the handler does not call it |
| `dynamodb:DescribeTable` (`grantWriteData`) | AuditLog table and `/index/*` | Part of `grantWriteData`; the handler does not call it |
