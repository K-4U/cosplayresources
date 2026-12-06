# store-locations

- **Called by** the frontend through `lookupAddress`, `addLocation`, `removeLocation` and `removeStoreLocations`.
- **Sending data to** the Location table, the AuditLog table and a rate-limit table; address lookups go to PDOK; notifications go to the notification bus.
- **Why:** the direct write path for shops: owners and staff add and remove branches here. Everybody else suggests a branch and reports one through the generic feedback Lambda (`Report` with a `subTargetId`, `Suggestion` on the field `locations`).

## IAM permissions

`grantReadWriteData` = read set (`GetItem`, `Query`, `Scan`, `BatchGetItem`, `ConditionCheckItem`, `DescribeTable`, `GetRecords`, `GetShardIterator`) + write set (`PutItem`, `UpdateItem`, `DeleteItem`, `BatchWriteItem`) on the table and its `/index/*`.

| IAM action | Resource | Why |
| --- | --- | --- |
| `grantReadWriteData` | Location table | `dynamo.get` / `query` (by `storeId` index) the branches; `transactWrite` inserts and removes them (`addLocation`, `removeLocation`, `removeStoreLocations`). |
| `dynamodb:Query` | Location `/index/*` | Query by `LOCATION_STORE_INDEX`. Already covered by the grant above; added explicitly. |
| `dynamodb:GetItem`, `Query`, `Scan`, `BatchGetItem`, `ConditionCheckItem`, `DescribeTable`, `GetRecords`, `GetShardIterator` (`grantReadData`) | Store and Draft tables and `/index/*` | `dynamo.get` checks the store exists and who owns it (live row or the owner's draft). Never writes. |
| `dynamodb:PutItem`, `UpdateItem`, `DeleteItem`, `BatchWriteItem`, `DescribeTable` (`grantWriteData`) | AuditLog table and `/index/*` | `auditRow` is written in the same `transactWrite` as each create or delete. |
| `dynamodb:UpdateItem` (`counters.grant`) | StoreLocationsRateLimit table (own table, TTL `expiresAt`) | `dynamo.update` increments the per-user, per-hour `addLocation` counter. |

PDOK address lookups are plain HTTPS; no IAM. Not granted `events:PutEvents` (no `notifies: true`).
