# notifications

- **Called by** an SQS queue, fed by a rule on the notification bus that `notify()` puts events on (a failed message goes to a dead-letter queue after 5 tries, with an alarm).
- **Sending data to** the Notification table through AppSync (so the owner's subscriptions fire); reads ModuleSettings and Cognito groups for recipients.
- **Why:** the one place that validates a request, picks the recipients, applies their switches and stores the row.

## IAM permissions

| IAM action | Resource | Why |
| --- | --- | --- |
| `sqs:ReceiveMessage`, `DeleteMessage`, `ChangeMessageVisibility`, `GetQueueUrl`, `GetQueueAttributes` | Notification queue | `SqsEventSource`: Lambda polls the queue that the bus rule feeds. |
| `dynamodb:GetItem`, `Query`, `Scan`, `BatchGetItem`, `ConditionCheckItem`, `DescribeTable`, `GetRecords`, `GetShardIterator` (`grantReadData`) | ModuleSettings table and `/index/*` | `dynamo.get` of `{userId, moduleKey}` to apply the recipient's notification switches. |
| same `grantReadData` set | Notification table and `/index/*` | Reads existing rows (idempotency, handled stamp). |
| `dynamodb:Query` | Notification `/index/<NOTIFICATION_TARGET_INDEX>` | `dynamo.query` by `targetKey` finds every staff row of an item to stamp it handled. Already covered by the grant above; added explicitly. |
| `cognito-idp:ListUsersInGroup` | User pool | `ListUsersInGroupCommand` lists Admin / Moderator members as staff recipients. |
| `appsync:GraphQL` (`allow.resource(notificationsFn).to(['mutate'])` in `data/resource.ts`) | The data API's Mutation fields | IAM-signed `create` (new row) and `update` (handled stamp) mutations of Notification, so owners' subscriptions fire. Added implicitly by Amplify, which also sets `AMPLIFY_DATA_GRAPHQL_ENDPOINT`. |

No direct write access to the Notification table: rows are written only through AppSync.
