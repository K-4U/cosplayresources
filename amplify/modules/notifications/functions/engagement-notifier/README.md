# engagement-notifier

- **Called by**
  - the Vote table stream (INSERT, MODIFY)
  - the TipFavourite table stream
  - the StoreFavourite table stream
  - the FeaturedCosplay table stream
- **Sending data to**
  - the notification bus (EventBridge) through `notify()`: upvote and favourite milestones and 'you were featured'
- **Why:** the browser writes those rows through AppSync, so the streams see every one. Only reads tables.
- Rows written by a data migration (`#shared/migrated`) never notify.

## IAM permissions

| IAM action | Resource | Why |
| --- | --- | --- |
| `dynamodb:GetItem` (`grantReadData`) | Tip and Store tables and `/index/*` | `dynamo.get` (projecting `owner`) finds who owns the tip or store that was favourited or voted on. |
| `dynamodb:Query` (`grantReadData`) | Tip and Store tables and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:Scan` (`grantReadData`) | Tip and Store tables and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:BatchGetItem` (`grantReadData`) | Tip and Store tables and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:ConditionCheckItem` (`grantReadData`) | Tip and Store tables and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:DescribeTable` (`grantReadData`) | Tip and Store tables and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:GetRecords` (`grantReadData`) | Tip and Store tables and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:GetShardIterator` (`grantReadData`) | Tip and Store tables and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:Query` (`grantReadData`) | Vote, TipFavourite, StoreFavourite and FeaturedCosplay tables and `/index/*` | `dynamo.count` per target on Vote, TipFavourite and StoreFavourite. |
| `dynamodb:GetItem` (`grantReadData`) | Vote, TipFavourite, StoreFavourite and FeaturedCosplay tables and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:Scan` (`grantReadData`) | Vote, TipFavourite, StoreFavourite and FeaturedCosplay tables and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:BatchGetItem` (`grantReadData`) | Vote, TipFavourite, StoreFavourite and FeaturedCosplay tables and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:ConditionCheckItem` (`grantReadData`) | Vote, TipFavourite, StoreFavourite and FeaturedCosplay tables and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:DescribeTable` (`grantReadData`) | Vote, TipFavourite, StoreFavourite and FeaturedCosplay tables and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:GetRecords` (`grantReadData`) | Vote, TipFavourite, StoreFavourite and FeaturedCosplay tables and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:GetShardIterator` (`grantReadData`) | Vote, TipFavourite, StoreFavourite and FeaturedCosplay tables and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:Query` | Vote, TipFavourite, StoreFavourite `/index/*` | `dynamo.count` per target (upvotes only for Vote) to detect milestones. Already covered by the grant above; added explicitly. |
| `dynamodb:DescribeStream` | Vote, TipFavourite, StoreFavourite, FeaturedCosplay table streams | `DynamoEventSource` (INSERT / MODIFY filters): Lambda polls the changes. |
| `dynamodb:GetRecords` | Vote, TipFavourite, StoreFavourite, FeaturedCosplay table streams | `DynamoEventSource` (INSERT / MODIFY filters): Lambda polls the changes. |
| `dynamodb:GetShardIterator` | Vote, TipFavourite, StoreFavourite, FeaturedCosplay table streams | `DynamoEventSource` (INSERT / MODIFY filters): Lambda polls the changes. |
| `dynamodb:ListStreams` | `*` | Added by `DynamoEventSource`; `ListStreams` has no resource-level scope. |
| `events:PutEvents` | Notification event bus | `notify()` publishes milestone and "you were featured" events (`allowNotifying`, `notifies: true`). |
