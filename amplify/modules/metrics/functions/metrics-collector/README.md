# metrics-collector

- **Called by**
  - the TipFavourite DynamoDB stream (INSERT, REMOVE)
  - the StoreFavourite DynamoDB stream (INSERT, REMOVE)
- **Sending data to**
  - the MetricsTable: daily `favouriteAdds` / `favouriteRemoves` per item
- **Why:** favourites are written by the browser through AppSync, so the stream is the one place that sees every add and remove.

## IAM permissions

| IAM action | Resource | Why |
| --- | --- | --- |
| `dynamodb:UpdateItem` | MetricsTable | `bumpItem` increments today's counter. |
| `dynamodb:DescribeStream` | TipFavourite, StoreFavourite streams | `DynamoEventSource`: Lambda polls the records. |
| `dynamodb:GetRecords` | TipFavourite, StoreFavourite streams | `DynamoEventSource`: Lambda polls the records. |
| `dynamodb:GetShardIterator` | TipFavourite, StoreFavourite streams | `DynamoEventSource`: Lambda polls the records. |
| `dynamodb:ListStreams` | `*` | Added by `DynamoEventSource`; `ListStreams` has no resource-level scope. |
