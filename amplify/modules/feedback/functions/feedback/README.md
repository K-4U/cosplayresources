# feedback

- **Called by** the frontend through `reportTarget`, `suggestEdit`, `decideReport`, `decideSuggestion`, `dismissFeedback`, `targetFeedback`, `reviewQueue`, `reopenStore`, `unpublishStore` and `unpublishTip`.
- **Sending data to** the Report and Suggestion tables (the Store and Draft tables through the Store adapter, the Tip table through the Tip adapter, the Comment table through the Comment adapter), AuditLog (also read, through its `entityId` index, for the original text of a removed comment), a rate-limit table, the notification bus, and the `fetch-url-metadata` and `store-screenshot` Lambdas.
- **Why:** the only write path for reports and suggested edits; a module plugs in through the `feedback-target.ts` adapter in its own folder (listed in `src/handler.ts`).

## IAM permissions

`grantReadWriteData` = read set (`GetItem`, `Query`, `Scan`, `BatchGetItem`, `ConditionCheckItem`, `DescribeTable`, `GetRecords`, `GetShardIterator`) + write set (`PutItem`, `UpdateItem`, `DeleteItem`, `BatchWriteItem`) on the table and its `/index/*`.

| IAM action | Resource | Why |
| --- | --- | --- |
| `grantReadWriteData` | Report table | `dynamo.get`/`query` (by the `targetId`, `owner` and `status` indexes) the reports; `transactWrite` inserts, decides and removes them. |
| `grantReadWriteData` | Suggestion table | Same for suggestions: replaces an earlier suggestion of the same target, accepts or rejects. |
| `dynamodb:Query` | Report and Suggestion `/index/*` | Query by the `targetId`, `owner` and `status` indexes (`REPORT_TARGET_INDEX`, `REPORT_OWNER_INDEX`, `REPORT_STATUS_INDEX` and the `SUGGESTION_*` ones). Already covered by the grant above; added explicitly. |
| `grantReadWriteData` | Store table | Store adapter: reads the store, sets `closedAt` / `websiteDownAt` / `unpublished*`, applies an accepted suggestion, writes the fetched `faviconUrl`. |
| `grantReadWriteData` | Draft table | Store adapter: reads the owner's draft and patches it when a suggestion is accepted. |
| `grantReadWriteData` | Tip table | Tip adapter: reads the tip; a confirmed report or `unpublishTip` sets `published` / `unpublished*`. |
| `grantReadWriteData` | Comment table | Comment adapter: reads the comment; a confirmed report removes it or replaces its text. |
| `grantReadWriteData` | Location table | Store adapter: closes or deletes a branch, adds a suggested branch. |
| `dynamodb:Query` | Location `/index/*` | Lists a store's branches by `LOCATION_STORE_INDEX` (`storeId`). Already covered by the grant above; added explicitly. |
| `dynamodb:PutItem`, `UpdateItem`, `DeleteItem`, `BatchWriteItem`, `DescribeTable` (`grantWriteData`) | AuditLog table and `/index/*` | Audit rows are written inside the same `transactWrite` as the store, tip or comment change. |
| `dynamodb:Query` | AuditLog table and `/index/*` | `dynamo.query` by `entityId` index to show the original text of a removed comment in the review queue. Nothing else is read. |
| `dynamodb:UpdateItem` (`counters.grant`) | FeedbackRateLimit table (own table, TTL `expiresAt`) | `dynamo.update` increments the per-user, per-hour send counter. |
| `lambda:InvokeFunction` (`grantInvoke`) | `fetch-url-metadata` function | `InvokeCommand` fetches the favicon for a newly accepted website. |
| `lambda:InvokeFunction` (`grantInvoke`) | `store-screenshot` function | `InvokeCommand` takes the screenshot of a newly accepted website. |
| `events:PutEvents` | Notification event bus | `notify()` tells reporters and owners of a decision (`allowNotifying`, `notifies: true`). |
