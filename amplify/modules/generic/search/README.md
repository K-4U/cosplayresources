# search

- **Called by** the frontend through the search query (guests with the API key, signed-in users with a bigger limit).
- **Sending data to** nothing but its answer: reads Tip, Store, NewsItem, Profile, tag and Location tables, and counts searches per user or IP in a rate-limit table.
- **Why:** one tantivy index (Python) across tips, stores, profiles and news; drafts and comments are never searched.

## IAM permissions

| IAM action | Resource | Why |
| --- | --- | --- |
| `dynamodb:Scan` (`grantReadData`) | Tip, Store, NewsItem, Profile, TipTag, StoreTag and Location tables | `source.py` scans every row (following pagination) to build the tantivy index. |
| `dynamodb:GetItem`, `Query`, `BatchGetItem`, `ConditionCheckItem`, `DescribeTable`, `GetRecords`, `GetShardIterator` (rest of `grantReadData`) | Same tables and their `/index/*` | Part of the Amplify/CDK read grant; the handler only calls `scan`. Never writes. |
| `dynamodb:UpdateItem` (`counters.grant`) | SearchRateLimit table (own table, TTL `expiresAt`) | `ratelimit.py` `update_item` counts searches per user or IP per minute. |
