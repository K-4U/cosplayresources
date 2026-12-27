# notifications

- **Called by**
  - an SQS queue, fed by a rule on the notification bus that `notify()` puts events on (a failed message goes to a dead-letter queue after 5 tries, with an alarm)
- **Sending data to**
  - the Notification table, through AppSync (so the owner's subscriptions fire)
- **Reads** ModuleSettings and Cognito groups for recipients.
- **Why:** the one place that validates a request, picks the recipients, applies their switches and stores the row.

## IAM permissions

| IAM action | Resource | Why |
| --- | --- | --- |
| `sqs:ReceiveMessage` | Notification queue | `SqsEventSource`: Lambda polls the queue that the bus rule feeds. |
| `sqs:DeleteMessage` | Notification queue | `SqsEventSource`: Lambda polls the queue that the bus rule feeds. |
| `sqs:ChangeMessageVisibility` | Notification queue | `SqsEventSource`: Lambda polls the queue that the bus rule feeds. |
| `sqs:GetQueueUrl` | Notification queue | `SqsEventSource`: Lambda polls the queue that the bus rule feeds. |
| `sqs:GetQueueAttributes` | Notification queue | `SqsEventSource`: Lambda polls the queue that the bus rule feeds. |
| `dynamodb:GetItem` (`grantReadData`) | ModuleSettings table and `/index/*` | `dynamo.get` of `{userId, moduleKey}` to apply the recipient's notification switches. |
| `dynamodb:Query` (`grantReadData`) | ModuleSettings table and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:Scan` (`grantReadData`) | ModuleSettings table and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:BatchGetItem` (`grantReadData`) | ModuleSettings table and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:ConditionCheckItem` (`grantReadData`) | ModuleSettings table and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:DescribeTable` (`grantReadData`) | ModuleSettings table and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:GetRecords` (`grantReadData`) | ModuleSettings table and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:GetShardIterator` (`grantReadData`) | ModuleSettings table and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:Query` (`grantReadData`) | Notification table and `/index/*` | `dynamo.query` by `targetKey` finds the rows to stamp handled. |
| `dynamodb:GetItem` (`grantReadData`) | Notification table and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:Scan` (`grantReadData`) | Notification table and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:BatchGetItem` (`grantReadData`) | Notification table and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:ConditionCheckItem` (`grantReadData`) | Notification table and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:DescribeTable` (`grantReadData`) | Notification table and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:GetRecords` (`grantReadData`) | Notification table and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:GetShardIterator` (`grantReadData`) | Notification table and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:Query` | Notification `/index/<NOTIFICATION_TARGET_INDEX>` | `dynamo.query` by `targetKey` finds every staff row of an item to stamp it handled. Already covered by the grant above; added explicitly. |
| `cognito-idp:ListUsersInGroup` | User pool | `ListUsersInGroupCommand` lists Admin / Moderator members as staff recipients. |
| `appsync:GraphQL` (`allow.resource(notificationsFn).to(['mutate'])` in `data/resource.ts`) | The data API's Mutation fields | IAM-signed `create` (new row) and `update` (handled stamp) mutations of Notification, so owners' subscriptions fire. Added implicitly by Amplify, which also sets `AMPLIFY_DATA_GRAPHQL_ENDPOINT`. |

No direct write access to the Notification table: rows are written only through AppSync.
