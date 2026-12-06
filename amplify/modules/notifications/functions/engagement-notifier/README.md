# engagement-notifier

- **Called by** the streams of Vote (INSERT, MODIFY), TipFavourite, StoreFavourite and FeaturedCosplay.
- **Sending data to** the notification bus (EventBridge) through `notify()`: upvote and favourite milestones and 'you were featured'.
- **Why:** the browser writes those rows through AppSync, so the streams see every one. Only reads tables.

## IAM permissions

| IAM action | Resource | Why |
| --- | --- | --- |
| `dynamodb:GetItem`, `Query`, `Scan`, `BatchGetItem`, `ConditionCheckItem`, `DescribeTable`, `GetRecords`, `GetShardIterator` (`grantReadData`) | Tip and Store tables and `/index/*` | `dynamo.get` (projecting `owner`) finds who owns the tip or store that was favourited or voted on. |
| same `grantReadData` set | Vote, TipFavourite, StoreFavourite and FeaturedCosplay tables and `/index/*` | Reads rows of the streamed tables; counts per target. |
| `dynamodb:Query` | Vote, TipFavourite, StoreFavourite `/index/*` | `dynamo.count` per target (upvotes only for Vote) to detect milestones. Already covered by the grant above; added explicitly. |
| `dynamodb:DescribeStream`, `GetRecords`, `GetShardIterator` | Vote, TipFavourite, StoreFavourite, FeaturedCosplay table streams | `DynamoEventSource` (INSERT / MODIFY filters): Lambda polls the changes. |
| `dynamodb:ListStreams` | `*` | Added by `DynamoEventSource`; `ListStreams` has no resource-level scope. |
| `events:PutEvents` | Notification event bus | `notify()` publishes milestone and "you were featured" events (`allowNotifying`, `notifies: true`). |
