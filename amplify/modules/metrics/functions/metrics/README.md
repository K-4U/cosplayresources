# metrics

- **Called by**
  - the frontend, through `recordItemView` (public detail pages)
  - the frontend, through `adminMetrics` (Admin, Moderator)
  - the frontend, through `storageMetrics` (Admin)
- **Sending data to**
  - the MetricsTable: daily view counters only (read for the dashboard and storage history)
- **Why:** the only reader of the content tables for the dashboard and the only writer of page-view counters. Staff views and unpublished items are never counted.

## IAM permissions

| IAM action | Resource | Why |
| --- | --- | --- |
| `dynamodb:UpdateItem` (`grantReadWriteData`) | MetricsTable | `bumpItem` increments views. |
| `dynamodb:Query` (`grantReadWriteData`) | MetricsTable | The dashboard queries the last 60 days of counters and the daily storage snapshots. |
| `dynamodb:GetItem` (`grantReadWriteData`) | MetricsTable | Reads the current storage report. |
| `dynamodb:Scan` (`grantReadWriteData`) | MetricsTable | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:BatchGetItem` (`grantReadWriteData`) | MetricsTable | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:ConditionCheckItem` (`grantReadWriteData`) | MetricsTable | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:DescribeTable` (`grantReadWriteData`) | MetricsTable | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:GetRecords` (`grantReadWriteData`) | MetricsTable | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:GetShardIterator` (`grantReadWriteData`) | MetricsTable | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:PutItem` (`grantReadWriteData`) | MetricsTable | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:DeleteItem` (`grantReadWriteData`) | MetricsTable | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:BatchWriteItem` (`grantReadWriteData`) | MetricsTable | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:Scan` (`grantReadData`) | Tip, Store, NewsItem, Comment, TipFavourite, StoreFavourite, Report, Suggestion, Profile tables and their `/index/*` | `dynamo.scan` counts members, content, comments, favourites and the moderation backlog. |
| `dynamodb:GetItem` (`grantReadData`) | Tip, Store, NewsItem, Comment, TipFavourite, StoreFavourite, Report, Suggestion, Profile tables and their `/index/*` | `dynamo.get` of the tip, store or news item whose view is counted. |
| `dynamodb:Query` (`grantReadData`) | Tip, Store, NewsItem, Comment, TipFavourite, StoreFavourite, Report, Suggestion, Profile tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:BatchGetItem` (`grantReadData`) | Tip, Store, NewsItem, Comment, TipFavourite, StoreFavourite, Report, Suggestion, Profile tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:ConditionCheckItem` (`grantReadData`) | Tip, Store, NewsItem, Comment, TipFavourite, StoreFavourite, Report, Suggestion, Profile tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:DescribeTable` (`grantReadData`) | Tip, Store, NewsItem, Comment, TipFavourite, StoreFavourite, Report, Suggestion, Profile tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:GetRecords` (`grantReadData`) | Tip, Store, NewsItem, Comment, TipFavourite, StoreFavourite, Report, Suggestion, Profile tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:GetShardIterator` (`grantReadData`) | Tip, Store, NewsItem, Comment, TipFavourite, StoreFavourite, Report, Suggestion, Profile tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `cognito-idp:ListUsersInGroup` | User pool | Current member count per self-assignable group. |
