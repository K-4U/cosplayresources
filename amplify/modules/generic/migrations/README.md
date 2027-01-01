# Data migrations

- **Called by**
  - `amplify.yml`, right after `ampx pipeline-deploy`, on every branch
  - a person, through `just migrate` (own sandbox)
- **Sending data to**
  - the model tables: whatever the pending migrations change
  - the ledger table (`MigrationLedger`): one row per applied migration, and the run lock
- **Why:** app code only knows the current data shape. Old rows are brought to that shape once, here, instead of being handled everywhere.
- **Runner:** [ddb-migration-tools](https://github.com/DavidWells/ddb-migrations) (`ddb-migrate`): ledger, checksums, run lock, retries. Young and from one author, so pinned to an exact version: read the diff before an upgrade.
- **Ours:** only the ledger table, the config with Amplify's table names, and `updateRows`.

## Writing one

1. `just migration-new tip tags to ids` creates `versions/<utc-minute>_tip-tags-to-ids.ts`.
2. Fill in `up`. `updateRows` is enough for most changes:

   ```ts
   import {updateRows} from '../update-rows';

   await updateRows(ctx, 'Tip', row => row.tagNames ? {set: {tagIds: toIds(row.tagNames)}, remove: ['tagNames']} : undefined)
   ```

3. `just migrate --dry-run`, then `just migrate`, on your sandbox.

Rules:

- **Safe to run twice.** DynamoDB cannot roll back: a migration that fails halfway starts again from the top.
- **Never edit, rename or remove an applied migration.** An edit makes the next run refuse; a renamed file runs again. Write a new one.
- **Keep it self-contained.** Do not import app code that changes later. An import is not part of the checksum.
- **Copies of the data count too.** Changing a field of a draftable item (store, tip, news) also means:
  - `Draft.payload`: JSON with the same fields. An old name in there is ignored and the new one starts empty. Key: `['entityType', 'entityId']`.
  - open `Suggestion` rows: `field`, `proposedValue`, `baseValue` and `prepared`.
- **Top-level fields only in `updateRows`.** To change something inside an object, set the whole object; `a.b` is refused.
- **A dry run is only dry for `updateRows`.** Any other write must check `ctx.dryRun` itself.
- **Forward only.** Leave the generated `down` as it is; a mistake is repaired by a new migration, or from point-in-time recovery.
- **`updateRows` does not touch `updatedAt`** and reads the whole table into memory. For a very large table, page through `ctx.ddb` with `ctx.checkpoint()` instead.

## Deploy order

The new Lambdas and schema are live for a moment before the migration ran, and the old frontend until the build is done. So:

- **New optional field that old rows may lack:** one deploy, no migration.
- **Everything else** (rename, removal, new required field, filled-in or changed values): two deploys.
  1. Add the new field (optional), let the site write the new shape, and migrate.
  2. Migrate **again**, in a new file with the same change. Only then remove the old field or make the new one required, in this same deploy.

The second migration is not optional: the old site, and every tab that was still open, kept writing the old shape after the first one ran. Leave enough time between the two for those tabs to be gone. The removed field is out of the schema by then, but still in the table, so the migration can read it.

- **Keys, indexes, model names:** not a data migration. These can replace a table: ask first (see "DynamoDB safety" in the backend instructions).

A failed migration stops the build: the new frontend is not published, but the new backend stays. Fix the migration (it did not complete, so it may be edited) and deploy again.

## Side effects: table streams

A migration writes to the real tables, so the stream Lambdas see every change:

- `updateRows` marks every row it writes (`_migrationMark`, `#shared/migrated`), which is how they recognise a migration. **A row you write yourself through `ctx.ddb` needs `...migrationMark()` in it too, also a new one.**
- `audit-stream` writes an `AuditLog` row per changed row, with `migration` as the actor. Which one: the ledger has the times.
- `engagement-notifier`, `comment-notifier` and `welcome-email` skip marked rows.
- A deleted row carries no mark: its audit actor is `unknown`, as for every delete.
- New and deleted rows do reach `metrics-collector` and, for a new store, `store-screenshot`.

## Files

| File | What |
| --- | --- |
| `ledger.ts` | CDK: the ledger table and the SSM parameter with the table names |
| `parameter.ts` | The parameter's name: `/cosplayresources/migrations/<app id>/<branch>` |
| `ddb-migrations.config.ts` | Config of `ddb-migrate`: reads that parameter |
| `update-rows.ts` | `updateRows` |
| `versions/` | The migrations |

## Looking at a branch

```bash
AWS_APP_ID=<id> AWS_BRANCH=main node --import tsx node_modules/.bin/ddb-migrate -C amplify/modules/generic/migrations status --stage main
```

A killed build keeps the run lock for an hour; until then the next build fails with "Migration lock ... is held by". Wait, or run `up` by
hand with the same `--lock-owner`.

## IAM permissions

For the Amplify app's service role (the pipeline). Set by hand, see "Data migrations" in `DEPLOYMENT.md`.

| IAM action | Resource | Why |
| --- | --- | --- |
| `ssm:GetParameter` | `/cosplayresources/migrations/*` | the physical table names |
| `dynamodb:DescribeTable` | ledger table | checks that it exists |
| `dynamodb:Query` | ledger and model tables, model `/index/*` | applied migrations; a migration that queries |
| `dynamodb:Scan` | model tables | `updateRows` |
| `dynamodb:GetItem` | ledger and model tables | who holds the lock; a row that changed in between |
| `dynamodb:PutItem` | ledger and model tables | the lock; new rows |
| `dynamodb:DeleteItem` | model tables | only for a migration that removes rows |
| `dynamodb:UpdateItem` | ledger and model tables | status of a migration, gives the lock back; `updateRows` |
