# comment-notifier

- **Called by** the Comment table stream (INSERT only).
- **Sending data to** the notification bus (EventBridge) through `notify()`: the owner of the page and the author of the comment that was answered.
- **Why:** comments are written by the browser through AppSync, so the stream is the one place that sees every new comment. Only reads tables.

## IAM permissions

| IAM action | Resource | Why |
| --- | --- | --- |
| `dynamodb:GetItem`, `Query`, `Scan`, `BatchGetItem`, `ConditionCheckItem`, `DescribeTable` (`grantReadData`) | Comment, Store, Tip, NewsItem tables and their `/index/*` | `dynamo.get` of the page row and of the answered comment, projecting `owner`, to find who to notify. Never writes. |
| `dynamodb:GetRecords`, `GetShardIterator` (also part of `grantReadData`) | Comment, Store, Tip, NewsItem tables | Included in the read grant; the handler only consumes the Comment stream. |
| `dynamodb:DescribeStream`, `GetRecords`, `GetShardIterator` | Comment table stream | `DynamoEventSource` (INSERT filter): Lambda polls new comments. |
| `dynamodb:ListStreams` | `*` | Added by `DynamoEventSource`; `ListStreams` has no resource-level scope. |
| `events:PutEvents` | Notification event bus | `notify()` publishes the notification event to the bus (`allowNotifying`, `notifies: true`). |
