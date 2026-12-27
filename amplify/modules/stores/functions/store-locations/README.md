# store-locations

- **Called by**
  - the frontend, through `lookupAddress`
  - the frontend, through `addLocation`
  - the frontend, through `removeLocation`
  - the frontend, through `removeStoreLocations`
- **Sending data to**
  - the Location table
  - the AuditLog table
  - a rate-limit table
  - PDOK: address lookups
  - the notification bus: notifications
- **Why:** the direct write path for shops: owners and staff add and remove branches here. Everybody else suggests a branch and reports one through the generic feedback Lambda (`Report` with a `subTargetId`, `Suggestion` on the field `locations`).

## IAM permissions

`grantReadWriteData` = read set (`GetItem`, `Query`, `Scan`, `BatchGetItem`, `ConditionCheckItem`, `DescribeTable`, `GetRecords`, `GetShardIterator`) + write set (`PutItem`, `UpdateItem`, `DeleteItem`, `BatchWriteItem`) on the table and its `/index/*`.

| IAM action | Resource | Why |
| --- | --- | --- |
| `dynamodb:GetItem` (`grantReadWriteData`) | Location table and `/index/*` | `dynamo.get` of the branch to remove. |
| `dynamodb:Query` (`grantReadWriteData`) | Location table and `/index/*` | `dynamo.query` of a store's branches (by `storeId` index). |
| `dynamodb:PutItem` (`grantReadWriteData`) | Location table and `/index/*` | `transactWrite` inserts a branch (`addLocation`). |
| `dynamodb:DeleteItem` (`grantReadWriteData`) | Location table and `/index/*` | `transactWrite` deletes all branches of a store (`removeStoreLocations`). |
| `dynamodb:Scan` (`grantReadWriteData`) | Location table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:BatchGetItem` (`grantReadWriteData`) | Location table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:ConditionCheckItem` (`grantReadWriteData`) | Location table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:DescribeTable` (`grantReadWriteData`) | Location table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:GetRecords` (`grantReadWriteData`) | Location table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:GetShardIterator` (`grantReadWriteData`) | Location table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:UpdateItem` (`grantReadWriteData`) | Location table and `/index/*` | `transactWrite` sets `deletedAt` on a branch (`removeLocation`). |
| `dynamodb:BatchWriteItem` (`grantReadWriteData`) | Location table and `/index/*` | Part of `grantReadWriteData`; the handler does not call it |
| `dynamodb:Query` | Location `/index/*` | Query by `LOCATION_STORE_INDEX`. Already covered by the grant above; added explicitly. |
| `dynamodb:GetItem` (`grantReadData`) | Store and Draft tables and `/index/*` | `dynamo.get` checks the store exists and who owns it (live row or the owner's draft). Never writes. |
| `dynamodb:Query` (`grantReadData`) | Store and Draft tables and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:Scan` (`grantReadData`) | Store and Draft tables and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:BatchGetItem` (`grantReadData`) | Store and Draft tables and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:ConditionCheckItem` (`grantReadData`) | Store and Draft tables and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:DescribeTable` (`grantReadData`) | Store and Draft tables and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:GetRecords` (`grantReadData`) | Store and Draft tables and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:GetShardIterator` (`grantReadData`) | Store and Draft tables and `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:PutItem` (`grantWriteData`) | AuditLog table and `/index/*` | `auditRow` is written in the same `transactWrite` as each create or delete. |
| `dynamodb:UpdateItem` (`grantWriteData`) | AuditLog table and `/index/*` | Part of `grantWriteData`; the handler does not call it |
| `dynamodb:DeleteItem` (`grantWriteData`) | AuditLog table and `/index/*` | Part of `grantWriteData`; the handler does not call it |
| `dynamodb:BatchWriteItem` (`grantWriteData`) | AuditLog table and `/index/*` | Part of `grantWriteData`; the handler does not call it |
| `dynamodb:DescribeTable` (`grantWriteData`) | AuditLog table and `/index/*` | Part of `grantWriteData`; the handler does not call it |
| `dynamodb:UpdateItem` (`counters.grant`) | StoreLocationsRateLimit table (own table, TTL `expiresAt`) | `dynamo.update` increments the per-user, per-hour `addLocation` counter. |

PDOK address lookups are plain HTTPS; no IAM. Not granted `events:PutEvents` (no `notifies: true`).
