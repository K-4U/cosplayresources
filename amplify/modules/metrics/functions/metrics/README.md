# metrics

- **Called by** the frontend through `recordItemView` (public detail pages), `adminMetrics` (Admin, Moderator) and `storageMetrics` (Admin).
- **Sending data to** the MetricsTable (daily view counters only; read for the dashboard and storage history).
- **Why:** the only reader of the content tables for the dashboard and the only writer of page-view counters. Staff views and unpublished items are never counted.

## IAM permissions

| IAM action | Resource | Why |
| --- | --- | --- |
| `grantReadWriteData` | MetricsTable | `bumpItem` increments views; the dashboard queries the last 60 days of counters. |
| `grantReadData` | Tip, Store, NewsItem, Comment, TipFavourite, StoreFavourite, Report, Suggestion, Profile tables | `dynamo.scan` / `get` to count members, content, comments, favourites and the moderation backlog. |
| `cognito-idp:ListUsersInGroup` | User pool | Current member count per self-assignable group. |
