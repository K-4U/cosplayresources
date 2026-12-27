# feedback

- **Called by**
  - the frontend, through `reportTarget`
  - the frontend, through `suggestEdit`
  - the frontend, through `decideReport`
  - the frontend, through `decideSuggestion`
  - the frontend, through `dismissFeedback`
  - the frontend, through `targetFeedback`
  - the frontend, through `reviewQueue`
  - the frontend, through `reopenStore`
  - the frontend, through `unpublishStore`
  - the frontend, through `unpublishTip`
- **Sending data to**
  - the Report table
  - the Suggestion table
  - the Store, Draft and Location tables, through the Store adapter
  - the Tip table, through the Tip adapter
  - the Comment table, through the Comment adapter
  - the AuditLog table (also read, through its `entityId` index, for the original text of a removed comment)
  - a rate-limit table
  - the notification bus
  - the `fetch-url-metadata` Lambda
  - the `store-screenshot` Lambda
- **Why:** the only write path for reports and suggested edits; a module plugs in through the `feedback-target.ts` adapter in its own folder (listed in `src/handler.ts`).

## IAM permissions

`grantReadWriteData` = read set (`GetItem`, `Query`, `Scan`, `BatchGetItem`, `ConditionCheckItem`, `DescribeTable`, `GetRecords`, `GetShardIterator`) + write set (`PutItem`, `UpdateItem`, `DeleteItem`, `BatchWriteItem`) on the table and its `/index/*`.

| IAM action | Resource | Why |
| --- | --- | --- |
| `dynamodb:GetItem` (`grantReadWriteData`) | Report, Suggestion, Store, Draft, Tip, Comment and Location tables and their `/index/*` | `dynamo.get` of the report or suggestion, and through the adapters of the store, the owner's draft, the tip, the comment or the branch. |
| `dynamodb:Query` (`grantReadWriteData`) | Report, Suggestion, Store, Draft, Tip, Comment and Location tables and their `/index/*` | `dynamo.query` on Report and Suggestion (by target, owner and status) and on Location (by store). |
| `dynamodb:PutItem` (`grantReadWriteData`) | Report, Suggestion, Store, Draft, Tip, Comment and Location tables and their `/index/*` | `transactWrite` inserts a report, a suggestion or a suggested branch (Location). |
| `dynamodb:UpdateItem` (`grantReadWriteData`) | Report, Suggestion, Store, Draft, Tip, Comment and Location tables and their `/index/*` | Decides reports and suggestions; the adapters set `closedAt` / `websiteDownAt` / `published` / `unpublished*` / `faviconUrl`, patch the draft, close or delete a branch, and remove a comment or replace its text. |
| `dynamodb:DeleteItem` (`grantReadWriteData`) | Report, Suggestion, Store, Draft, Tip, Comment and Location tables and their `/index/*` | `transactWrite` removes a withdrawn report or suggestion, and an earlier suggestion for the same target. |
| `dynamodb:Scan` (`grantReadWriteData`) | Report, Suggestion, Store, Draft, Tip, Comment and Location tables and their `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:BatchGetItem` (`grantReadWriteData`) | Report, Suggestion, Store, Draft, Tip, Comment and Location tables and their `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:ConditionCheckItem` (`grantReadWriteData`) | Report, Suggestion, Store, Draft, Tip, Comment and Location tables and their `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:DescribeTable` (`grantReadWriteData`) | Report, Suggestion, Store, Draft, Tip, Comment and Location tables and their `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:GetRecords` (`grantReadWriteData`) | Report, Suggestion, Store, Draft, Tip, Comment and Location tables and their `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:GetShardIterator` (`grantReadWriteData`) | Report, Suggestion, Store, Draft, Tip, Comment and Location tables and their `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:BatchWriteItem` (`grantReadWriteData`) | Report, Suggestion, Store, Draft, Tip, Comment and Location tables and their `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:Query` | Report and Suggestion `/index/*` | Query by the `targetId`, `owner` and `status` indexes (`REPORT_TARGET_INDEX`, `REPORT_OWNER_INDEX`, `REPORT_STATUS_INDEX` and the `SUGGESTION_*` ones). Already covered by the grant above; added explicitly. |
| `dynamodb:Query` | Location `/index/*` | Lists a store's branches by `LOCATION_STORE_INDEX` (`storeId`). Already covered by the grant above; added explicitly. |
| `dynamodb:PutItem` (`grantWriteData`) | AuditLog table and `/index/*` | Audit rows are written inside the same `transactWrite` as the store, tip or comment change. |
| `dynamodb:UpdateItem` (`grantWriteData`) | AuditLog table and `/index/*` | Part of `grantWriteData`; the handler does not call it |
| `dynamodb:DeleteItem` (`grantWriteData`) | AuditLog table and `/index/*` | Part of `grantWriteData`; the handler does not call it |
| `dynamodb:BatchWriteItem` (`grantWriteData`) | AuditLog table and `/index/*` | Part of `grantWriteData`; the handler does not call it |
| `dynamodb:DescribeTable` (`grantWriteData`) | AuditLog table and `/index/*` | Part of `grantWriteData`; the handler does not call it |
| `dynamodb:Query` | AuditLog table and `/index/*` | `dynamo.query` by `entityId` index to show the original text of a removed comment in the review queue. Nothing else is read. |
| `dynamodb:UpdateItem` (`counters.grant`) | FeedbackRateLimit table (own table, TTL `expiresAt`) | `dynamo.update` increments the per-user, per-hour send counter. |
| `lambda:InvokeFunction` (`grantInvoke`) | `fetch-url-metadata` function | `InvokeCommand` fetches the favicon for a newly accepted website. |
| `lambda:InvokeFunction` (`grantInvoke`) | `store-screenshot` function | `InvokeCommand` takes the screenshot of a newly accepted website. |
| `events:PutEvents` | Notification event bus | `notify()` tells reporters and owners of a decision (`allowNotifying`, `notifies: true`). |
