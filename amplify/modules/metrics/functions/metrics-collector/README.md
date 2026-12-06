# metrics-collector

- **Called by** the TipFavourite and StoreFavourite DynamoDB streams (INSERT, REMOVE).
- **Sending data to** the MetricsTable (daily `favouriteAdds` / `favouriteRemoves` per item).
- **Why:** favourites are written by the browser through AppSync, so the stream is the one place that sees every add and remove.

## IAM permissions

| IAM action | Resource | Why |
| --- | --- | --- |
| `dynamodb:UpdateItem` | MetricsTable | `bumpItem` increments today's counter. |
| stream read (`DynamoEventSource`) | TipFavourite, StoreFavourite streams | Receives the records. |
