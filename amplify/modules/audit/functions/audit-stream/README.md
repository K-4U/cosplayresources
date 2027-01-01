# audit-stream

- **Called by**
  - the DynamoDB streams (NEW_AND_OLD_IMAGES) of every model declaring `lastModifiedBy`: the tables the browser writes directly through AppSync
- **Sending data to**
  - the AuditLog table (PutItem, `attribute_not_exists(id)`)
- **Why:** the audit trail is complete and server side: no client can write `AuditLog` (read-only for Moderator and Admin, no audit mutation exists). Every row is derived from the stream record, never from anything a client sent.
- **Pure core:** `src/audit.ts` (`deriveAudit` maps a record to 0..n rows, `createAuditStream` dedupes and writes), tested in `src/audit.test.ts`.

## What is audited

The core knows no model: `__typename` is the entity type, the key (`id`, or what the table is keyed by) the entity id, the label the first of name / title / nickname / character / username. Every attribute except `AUDIT_SYSTEM_FIELDS` (`#shared/audit`: ids, timestamps, `owner`, `lastModifiedBy`, Lambda-only screenshot / favicon / image fields) is diffed.

- INSERT: `create` with the fields as JSON. REMOVE: `delete` with the old fields as JSON.
- MODIFY: a `published` flip is `publish` / `unpublish`; `deletedAt` set is `soft_delete`; other changes are one `update` (a named `field` when exactly one changed, else JSON of the changed fields).
- The audited tables are those of every model that declares `lastModifiedBy: auditStampField()`; nothing in this module lists them.

## Who did it

- A stream record has no caller, so the actor is the row's `lastModifiedBy`. Every AppSync create and update of those models passes through a function that overwrites it with the caller's `ctx.identity.sub` (`amplify/modules/audit/stamp.ts`, spliced into the generated resolver pipelines as an APPSYNC_JS function), so no client can choose it. Its name is the actor's Profile nickname (one `GetItem`), else `unknown`.
- A row without `lastModifiedBy` was written by automation: actor `system`. A delete cannot be stamped (the row is gone): actor `unknown`.
- A row a data migration wrote (`_migrationMark` changed, `#shared/migrated`): actor `migration`, without an `actorName`.
- `targetUserId` is the row's `owner` when the actor is someone else.
- Not covered: a Lambda that rewrites an audited field of a row keeps the last client's stamp. The ones that do (feedback, soft delete) write their own AuditLog row in the same transaction, which this Lambda then skips.

## Not double-writing

- The feedback, soft-delete-comment and store-locations Lambdas write their AuditLog row in the same transaction as their change. Before writing, this Lambda queries AuditLog by `entityId` (`auditLogsByEntityId`) and skips a derived row when another row (not of this Lambda) has the same `entityType` within 30 seconds of the record.
- Rows of this Lambda never count for that check. Their ids are `stream-<eventID>-<index>`, so a retried record rewrites the same ids and the condition failure is treated as success.

## IAM permissions

| IAM action | Resource | Why |
| --- | --- | --- |
| `dynamodb:PutItem` (`grantWriteData`) | AuditLog table and its indexes | Writes the derived audit rows. |
| `dynamodb:BatchWriteItem` (`grantWriteData`) | AuditLog table and its indexes | Part of `grantWriteData`; the handler does not call it |
| `dynamodb:UpdateItem` (`grantWriteData`) | AuditLog table and its indexes | Part of `grantWriteData`; the handler does not call it |
| `dynamodb:DeleteItem` (`grantWriteData`) | AuditLog table and its indexes | Part of `grantWriteData`; the handler does not call it |
| `dynamodb:DescribeTable` (`grantWriteData`) | AuditLog table and its indexes | Part of `grantWriteData`; the handler does not call it |
| `dynamodb:GetItem` | Profile table | Looks up the actor's nickname. |
| `dynamodb:Query` | AuditLog table and `/index/*` | Finds the rows a transactional Lambda already wrote for the entity. |
| `dynamodb:DescribeStream` | table streams of every model declaring `lastModifiedBy` | `DynamoEventSource`: Lambda polls the streams. |
| `dynamodb:GetRecords` | table streams of every model declaring `lastModifiedBy` | `DynamoEventSource`: Lambda polls the streams. |
| `dynamodb:GetShardIterator` | table streams of every model declaring `lastModifiedBy` | `DynamoEventSource`: Lambda polls the streams. |
| `dynamodb:ListStreams` | `*` | Added by `DynamoEventSource`; no resource-level scope. |

Env: `AUDIT_TABLE`, `PROFILE_TABLE`.
