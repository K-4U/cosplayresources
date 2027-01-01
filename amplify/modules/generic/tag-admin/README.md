# tag-admin

- **Called by**
  - the frontend, through the `tagUsage` query (Admins)
  - the frontend, through the `mergeTags` mutation (Admins)
  - the frontend, through the `deleteTag` mutation (Admins)
- **Sending data to**
  - the Store table: `tagIds` with the tag replaced or taken out
  - the Tip table: `tagIds` with the tag replaced or taken out
  - the Draft table: the `tagIds` inside `payload`
  - the Suggestion table: `proposedValue` and `baseValue` of open suggested edits to a store's tags
  - the MaterialMapping table: `tagId` of the materials linked to a store tag; a row that would say the same twice is deleted
  - the StoreTag table: `deletedAt` of the merged or deleted tag
  - the TipTag table: `deletedAt` of the merged or deleted tag
  - the AuditLog table: one row per changed store or tip, and one for the tag
- **Arguments:** `model` is `StoreTag` or `TipTag`. Every answer is what used the tag before: `items` (stores or tips, drafts included) and `materials`.
- **Order:** the tag itself is marked deleted last. A run that failed or timed out halfway is simply run again.
- **Concurrent edits:** every write is conditional on the value that was read; when somebody saved in between, the row is read again and the change is made on top of theirs.
- **Audit:** the rows name the Admin. The audit stream skips a change that already has a row, and would otherwise name the item's last editor.
- **Why:** a tag id sits in many rows that the Admin's browser cannot all write (other people's drafts, suggested edits).

## IAM permissions

Granted in `resource.ts`, one statement per table, on top of the CloudWatch Logs execution role.

| IAM action | Resource | Why |
| --- | --- | --- |
| `dynamodb:GetItem` | StoreTag table | reads the tag and the merge target |
| `dynamodb:UpdateItem` | StoreTag table | marks the tag deleted |
| `dynamodb:GetItem` | TipTag table | reads the tag and the merge target |
| `dynamodb:UpdateItem` | TipTag table | marks the tag deleted |
| `dynamodb:Scan` | Store table | finds the stores with the tag |
| `dynamodb:GetItem` | Store table | reads a store again after a concurrent edit |
| `dynamodb:UpdateItem` | Store table | writes the new `tagIds` |
| `dynamodb:Scan` | Tip table | finds the tips with the tag |
| `dynamodb:GetItem` | Tip table | reads a tip again after a concurrent edit |
| `dynamodb:UpdateItem` | Tip table | writes the new `tagIds` |
| `dynamodb:Scan` | Draft table | finds the drafts with the tag |
| `dynamodb:GetItem` | Draft table | reads a draft again after a concurrent edit |
| `dynamodb:UpdateItem` | Draft table | writes the new `payload` |
| `dynamodb:Scan` | Suggestion table | finds the open suggested edits with the tag |
| `dynamodb:GetItem` | Suggestion table | reads a suggestion again after a concurrent decision |
| `dynamodb:UpdateItem` | Suggestion table | writes the new values |
| `dynamodb:Scan` | MaterialMapping table | finds the materials linked to the tag |
| `dynamodb:UpdateItem` | MaterialMapping table | links a material to the target, or to nothing |
| `dynamodb:DeleteItem` | MaterialMapping table | removes a row that would say the same twice |
| `dynamodb:PutItem` | AuditLog table | writes the audit rows |
