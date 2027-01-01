# comment-notifier

- **Called by**
  - the Comment table stream (INSERT only)
- **Sending data to**
  - the notification bus (EventBridge) through `notify()`: the owner of the page and the author of the comment that was answered
- **Why:** comments are written by the browser through AppSync, so the stream is the one place that sees every new comment. Only reads tables.
- Rows written by a data migration (`#shared/migrated`) never notify.

## IAM permissions

| IAM action | Resource | Why |
| --- | --- | --- |
| `dynamodb:GetItem` (`grantReadData`) | Comment, Store, Tip, NewsItem tables and their `/index/*` | `dynamo.get` of the page row and of the answered comment, projecting `owner`, to find who to notify. Never writes. |
| `dynamodb:Query` (`grantReadData`) | Comment, Store, Tip, NewsItem tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:Scan` (`grantReadData`) | Comment, Store, Tip, NewsItem tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:BatchGetItem` (`grantReadData`) | Comment, Store, Tip, NewsItem tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:ConditionCheckItem` (`grantReadData`) | Comment, Store, Tip, NewsItem tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:DescribeTable` (`grantReadData`) | Comment, Store, Tip, NewsItem tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:GetRecords` (`grantReadData`) | Comment, Store, Tip, NewsItem tables | Included in the read grant; the handler only consumes the Comment stream. |
| `dynamodb:GetShardIterator` (`grantReadData`) | Comment, Store, Tip, NewsItem tables | Included in the read grant; the handler only consumes the Comment stream. |
| `dynamodb:DescribeStream` | Comment table stream | `DynamoEventSource` (INSERT filter): Lambda polls new comments. |
| `dynamodb:GetRecords` | Comment table stream | `DynamoEventSource` (INSERT filter): Lambda polls new comments. |
| `dynamodb:GetShardIterator` | Comment table stream | `DynamoEventSource` (INSERT filter): Lambda polls new comments. |
| `dynamodb:ListStreams` | `*` | Added by `DynamoEventSource`; `ListStreams` has no resource-level scope. |
| `events:PutEvents` | Notification event bus | `notify()` publishes the notification event to the bus (`allowNotifying`, `notifies: true`). |
