# search

- **Called by**
  - the frontend, through the search query (guests with the API key, signed-in users with a bigger limit)
- **Sending data to**
  - a rate-limit table: counts searches per user or IP
- **Reads** the Tip, Store, NewsItem, Profile, tag and Location tables; the results only go back to the caller.
- **Why:** one tantivy index (Python) across tips, stores, profiles and news; drafts and comments are never searched.

## IAM permissions

| IAM action | Resource | Why |
| --- | --- | --- |
| `dynamodb:Scan` (`grantReadData`) | Tip, Store, NewsItem, Profile, TipTag, StoreTag and Location tables | `source.py` scans every row (following pagination) to build the tantivy index. |
| `dynamodb:GetItem` (`grantReadData`) | Same tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:Query` (`grantReadData`) | Same tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:BatchGetItem` (`grantReadData`) | Same tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:ConditionCheckItem` (`grantReadData`) | Same tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:DescribeTable` (`grantReadData`) | Same tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:GetRecords` (`grantReadData`) | Same tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:GetShardIterator` (`grantReadData`) | Same tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:UpdateItem` (`counters.grant`) | SearchRateLimit table (own table, TTL `expiresAt`) | `ratelimit.py` `update_item` counts searches per user or IP per minute. |
