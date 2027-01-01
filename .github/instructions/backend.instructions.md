---
applyTo: "amplify/**"
---

# Backend Architecture (Amplify Gen 2)

## AmplifyModule Pattern

**All Amplify resources MUST be wrapped in `defineModule()` from `amplify/modules/generic/AmplifyModule.ts`.** Never export a raw
`defineFunction` / `defineAuth` / `defineData` / `defineStorage` result directly.

```ts
// ✅ Correct
import {defineModule} from '../../../generic/AmplifyModule'

export const myFunc = defineModule({
    name: 'myFunc',
    resource: defineFunction({name: 'my-func', entry: './src/handler.ts'}),
    postInit(backend) {
        // CDK wiring here — IAM grants, environment variables, etc.
        backend.data.resources.tables['Todo'].grantReadData(backend.myFunc.resources.lambda)
    },
})

// ❌ Wrong — never export the resource directly
export const myFunc = defineFunction({...})
```

A module is listed in the `index.ts` of its folder (`amplify/modules/<module>/index.ts`, `export const <module>Modules: AmplifyModule[] = [myFunc, ...]`).
`backend.ts` imports ONE index per module and builds everything from those lists; it never names a function:

```ts
const modules: AmplifyModule[] = [...usersModules, ...genericModules, ...storesModules, ...]
registerModules(modules)
const backend = defineBackend(Object.fromEntries(modules.map(m => [m.name, m.resource])) as any)
for (const mod of modules) mod.postInit?.(backend)
```

A Lambda that sends notifications declares `notifies: true` in its `defineModule`; `backend.ts` then gives it the bus name and
`events:PutEvents` (`allowNotifying`) after all `postInit` callbacks ran. `tests/unit/amplify-modules.test.ts` fails when a
resource is not listed in an index, an index is not imported by `backend.ts`, or two modules share a `name`.

Use `getModule('name').getResource()` to reference another module's resource from within a `postInit` callback or
elsewhere in `amplify/`.

| File                              | Purpose                                                                |
|-----------------------------------|------------------------------------------------------------------------|
| `amplify/backend.ts`              | `defineBackend()` — imports one `index.ts` per module, runs every `postInit`, CDN / RUM / hosting rewrites / seeding |
| `amplify/modules/<module>/index.ts`       | The module's AmplifyModules (`export const <module>Modules`); `tips/` and `news/` have none (data only) |
| `amplify/auth/resource.ts`        | Amplify-mandated, thin: only `defineAuth(authProps)` (Amplify requires the call at this path) |
| `amplify/modules/users/auth/config.ts`    | Cognito user pool configuration (social login, triggers) and its CDK `postInit` |
| `amplify/data/resource.ts`        | Amplify-mandated. The COMPOSER: spreads the module fragments into one schema, `defineData` |
| `amplify/modules/<module>/data.ts`        | A module's models, custom types, queries and mutations + their authorization rules (`export const xData = {...}`) |
| `amplify/storage/resource.ts`     | Amplify-mandated, thin: only `defineStorage(storageProps)`             |
| `amplify/modules/generic/storage/config.ts` | S3 bucket access rules and the member-folder grants              |
| `amplify/modules/<module>/functions/<lambda>/resource.ts` | Lambda function definition (`fn.ts` for the bare `defineFunction`) |

## DynamoDB safety

- Every table (Amplify models: `backend.ts` loop over `amplifyDynamoDbTables`; plain CDK tables: in the constructor) has
  `deletionProtection: true` and `RemovalPolicy.RETAIN`, on every branch. A change that makes CloudFormation replace a table
  then fails the deploy instead of deleting the rows. `tests/unit/table-protection.test.ts` enforces it.
- Never change a model's key schema, add/rename/remove a `secondaryIndexes` entry, or rename a model/table without asking the
  user first; these are the changes that can replace a table.

## Data migrations

- A change to the shape or meaning of stored data ships with a migration: `amplify/modules/generic/migrations/versions/`, made with
  `just migration-new <name>`. Read `amplify/modules/generic/migrations/README.md` first: rules, deploy order (everything but a new optional
  field takes two deploys) and what the table streams do with migrated rows.
- `amplify.yml` runs the pending ones right after the backend deploy. Applied ones are in the ledger table with a checksum: never edit,
  rename or remove them.

## Folder layout

`amplify/` has two parts. The **Amplify-mandated entry points** `backend.ts`, `auth/resource.ts`, `storage/resource.ts` and
`data/resource.ts` stay thin: Amplify only accepts `defineAuth` / `defineStorage` / `defineData` when they are called from exactly
those paths, so those files hold only the call (or the schema composition); their configuration lives in `modules/`. **Our own
code is in `amplify/modules/`**: a module (`users`, `stores`, `comments`, `featured`, `notifications`, `feedback`, plus the
data-only `tips` and `news`) or `generic` (shared helpers, storage configuration, hosting, layers, search). Each module with a
resource has an `index.ts` that lists its AmplifyModules and is the ONLY thing `backend.ts` imports from it.
**Adding a function: put it in its module and list it in that module's `index.ts`. Adding a module: create the folder in
`modules/` with an `index.ts` and add ONE import line (plus one spread) to `backend.ts`.** Layout, the Lambda anatomy
(`resource.ts`, `fn.ts`, `README.md` at the top, ALL source in `src/`) and the steps: `amplify/README.md`.
A Lambda's `README.md` starts with `**Called by**` and `**Sending data to**`, each always a sublist (one entry per line, also when there is only one; never "Also sending data to").
IAM table in a Lambda's `README.md`: exactly ONE action per row, never two, also not for a CDK grant that gives several.

Lambdas reach DynamoDB through `amplify/modules/generic/shared/dynamo.ts` (the shared DocumentClient service: `get`, `put`,
`update`, `delete`, `query`, `count`, `scan`, `transactWrite` with the step builders, `isConditionFailed`,
`isTransactionCancelled`), never with raw `@aws-sdk/client-dynamodb` commands.

## Import aliases

- `#shared/x` = `amplify/modules/generic/shared/x`, `#modules/x` = `amplify/modules/x`, `#frontend/x` = `src/x` (frontend code shared with Lambdas).
- Defined as `paths` in root `tsconfig.json` (read by `ampx`/tsx and by `amplify/tsconfig.json`, which extends it and is what esbuild + IDE use), mirrored in `tsconfig.app.json`, `vite.config.ts`, `vitest.config.ts`. Not `package.json` `imports`: tsx/ampx does not resolve those.
- Use them instead of `../../../`; near relatives stay relative. `store-screenshot` keeps relative imports.

## Data Schema Models

Current models: `Profile`, `ModuleSettings`, `Store`, `Tip`, `NewsItem`, `Draft`, `Comment`, `Vote`, `TipFavourite`,
`StoreFavourite`, `AuditLog`, `StoreTag`, `TipTag`, `MaterialMapping`, `FeaturedCosplay`, `Location`, `Report`, `Suggestion`.

### Audit log

- `AuditLog` is read-only for clients (Admin and Moderator read). There is no client-callable audit mutation: nothing a client sends can become an audit row.
- Only server code writes it: the transactional Lambdas (soft-delete-comment, store-locations, feedback, comment moderation, tag-admin) in the same transaction as their change, `set-user-group` / `set-own-group` (entityType `UserGroup`, actor from the identity), and the `audit-stream` Lambda (`amplify/modules/audit/`), which derives rows from the DynamoDB streams of every model declaring `lastModifiedBy` and skips a change when a transactional Lambda already wrote a row for the same entity within ±30s.
- Actor: a stream record has no caller, so every AppSync create and update of an audited model carries `lastModifiedBy`, overwritten with `ctx.identity.sub` by an APPSYNC_JS function (a VTL resolver may hold JS functions) that `amplify/modules/audit/stamp.ts` splices into the generated resolver pipelines (directly before the data resolver; CDK escape hatch via `cfnResolvers`). A value a client sends is discarded. No `lastModifiedBy` = automation (actor `system`); nothing is hard-deleted, so every delete is an update that is stamped (`soft_delete`, actor = the caller). The field is declared once, `...auditStampField()` (`audit/stampField.ts`: `lastModifiedBy` has NO read or write grant for any client role; the `publicRead` resolvers strip it too, `useData()` leaves it out of its default selection, `HIDDEN_FIELDS`), identically on every audited model; the tag models have no owner and declare `...tagAuditStampField()`. A field rule makes Amplify demand field rules on every `.required()` field of the model (see Field-level auth below).
- The splice is pinned by `tests/unit/audit-stamp.test.ts` (synthesizes a real Amplify GraphQL API without deploying): an Amplify upgrade that reshapes the pipelines fails it, and `stampMutationPipelines` throws at synth. A new audited model: give it `...auditStampField()`: that one line is all, the stamp and the stream are attached to every model that declares it (found in the generated schema). The stream core is model-agnostic: it diffs every field except `AUDIT_SYSTEM_FIELDS` (`#shared/audit`), INSERT is `create`, MODIFY `update` (a `published` flip is `publish` / `unpublish`, `deletedAt` set is `soft_delete`), REMOVE `delete`.
- Never add a client audit call; a new audited model declares `...auditStampField()` instead.

`Draft` is the ONE generic working-copy model (`entityType` + `entityId` identifier, JSON `payload`, `assetKeys`, `isNew`,
`owner`) behind every draftable entity (tips, stores, news). It has **no public read**: an item that was never published
exists only as a `Draft`, so it is invisible to the API key. The live row (`Tip`, `Store`, `NewsItem`) is created on first
publish with the same id. A new draftable entity needs **no schema change** (see "Drafts" in the frontend instructions).
`published` on a live row is only for taking a once-live item offline; Store, Tip and NewsItem have no model-level public read: guests and users read them through `...publicRead('<Model>')`
(`modules/generic/publicRead.ts`, queries `public<Model>s` / `public<Model>`), which returns published rows plus
the caller's own; Moderator/Admin see all but deleted rows (nobody gets a deleted row from these queries: staff use the model, the admin pages). The frontend reaches them via `useData()` (it routes `list`/`get`). Comment and Vote keep a public read.

**No hard deletes** (decided 2026-12-14): `Store`, `Tip`, `NewsItem`, `Draft`, the four tag/category models and `Comment` have raw `delete` disabled; deleting sets `deletedAt` (a Draft's too) and every reader treats such a row as absent (public queries, tag lists filter `deletedAt` `attributeExists: false`, Lambdas skip a deleted draft). Saving a draft again clears its `deletedAt`. Favourites, votes and notifications are toggles and stay hard-deleted. `NewsItem` is Admin-only (Moderators have no news access).
`FeaturedCosplay` has raw `delete` disabled (`.disableOperations(['delete'])`): removal goes through the custom
mutation `removeFeaturedCosplay(id)` (Admin + Moderator, `featured-cleanup` Lambda), which also deletes the S3 objects
and invalidates the CDN. Images are processed by the S3/EventBridge-triggered `resize-featured-image` Lambda.

`Comment` has raw `delete` disabled too, and `deleted` / `owner` are read-only fields for clients: deleting goes through
the custom mutation `softDeleteComment(id, reason?)` (any signed-in user may call it; the `soft-delete-comment` Lambda
only lets the author, a Moderator or an Admin through). One DynamoDB transaction writes the `AuditLog` row (original
author in `targetUserId`, full original text in `oldValue`, deleter in `actorId`, optional moderator `reason`, where the
comment lived in `entityPath`) and anonymises the comment (`content` blanked, `owner` and `commentType` removed,
`deleted: true`), so a delete can never skip its audit. The comment stays in the thread as `[deleted]`. Never write
`deleted` or `owner` from the client.
The steps (audit insert + guarded update) live in `amplify/modules/comments/comment-moderation.ts` (`softDeleteSteps`,
`moderatorEditSteps`, `originalTextOf`): the soft-delete Lambda and the feedback Lambda's comment adapter share them, so a delete
through a report is the same delete. `Comment.editedByModeratorAt` is a Lambda-only field (read-only for clients): a moderator's
replacement of the text through a report sets it, with an `AuditLog` row `moderator_edit` (`oldValue` the original, `newValue` the new text).

`Location` (a shop address / branch of a store, public read) has raw create/update/delete disabled: every write goes through
the `store-locations` Lambda (`amplify/modules/stores/functions/store-locations/`), behind four custom mutations and one query
(`lookupAddress`, the address preview while typing: signed-in, 240 per hour; `addLocation`, `removeLocation`, `removeStoreLocations`).
There is NO parallel review system for shops: a reported branch is a `Report` with a `subTargetId`, a suggested branch is a
`Suggestion` on the field `locations` (see "Branches" under the Feedback module below). Spec of the data: `brainstorms/2026-12-04-store-locations-spec.md`
(superseded for the review flow by `brainstorms/2026-12-05-generic-feedback-design.md`).

- **Layout**: `locations.ts` is the pure core (DynamoDB, the `Geocoder`, the clock and the table names are injected),
  `pdok.ts` the ONLY file that knows PDOK (query, response parsing; `centroide_ll` is longitude first), `handler.ts` only
  wires and dispatches on `event.fieldName` (Amplify hands a custom mutation's Lambda `{typeName, fieldName, arguments, identity}`, NOT the AppSync event: there is no `event.info`), `resource.ts` the IAM grants, env vars and the `StoreLocationsRateLimit`
  counter table. The pure address rules (`amplify/modules/stores/address.ts`: postcode, addition, same-address key, `describeAddress`) are shared with the Store feedback adapter. Tests: `locations.test.ts` (`node:test` with an in-memory fake DynamoDB: `npm run test:lambda -- store-locations`).
- **Ownership is decided server-side**: the caller owns a store when the live `Store.owner` equals their Cognito `sub`; only a never-published store
  is owned through its `Draft` row (`entityType` `Store`) `owner` (`ownsEntity`, `#shared/ownership`: a Draft id is client-chosen, so a Draft never overrides a live row); Moderator/Admin come from the identity's groups. Only owners and Moderators/Admins
  call `addLocation` (a `Location` at once); anybody else suggests a branch through the feedback Lambda. `removeLocation`
  soft-deletes (`deletedAt`, with an audit row); open reports on that branch stay in the queue (the part is gone: dismiss or confirm without an action).
- **Expected refusals are data**: `LocationResult.error` is `INVALID_POSTCODE | INVALID_HOUSE_NUMBER | INVALID_ADDITION |
  INVALID_INPUT | STORE_NOT_FOUND | DUPLICATE | ADDRESS_NOT_FOUND | LOCATION_NOT_FOUND | RATE_LIMITED (+ retryAfter) |
  LOOKUP_FAILED` (PDOK down: `reportError`, never thrown). Limit: 30 `addLocation` calls per user per hour. Refused callers throw `ForbiddenError`.
- **Closed branches**: `Location.closedAt` is written ONLY by the feedback Lambda (a confirmed `branch_closed` report with action
  `close_branch`); the branch stays (a closed branch still counts as a listed address, so it cannot be suggested again) and is
  shown with a closed pill. Closed branches never count as open shops (near me, the editor's "needs a shop" count, the search city index).
- **Audit**: `AuditLog` rows with `entityType: 'Store'`, `entityId` = the store, `field: 'location'`, `newValue` "street number, city" (`closed: ...` for a closed branch).
- **Indexes**: queries by `storeId` use the Amplify-generated GSI name `locationsByStoreId` (constant in `address.ts`).

## Reports and suggested edits (the Feedback module)

`Report` (a report on a target: for stores `closed | duplicate | scam | website_dead | branch_closed | branch_wrong_address | branch_not_a_shop | screenshot | other`) and `Suggestion` (a suggested new
value for ONE field of the target) are module-agnostic: every row names its `targetModule` (`Store`) and `targetId`. Raw
create/update/delete are disabled and the rows are readable by their author, Moderators and Admins: every write goes through the
`feedback` Lambda (`amplify/modules/feedback/functions/feedback/`), behind ten operations (`reportTarget(..., subTargetId)`, `suggestEdit`, `decideReport(id, decision, note, action, text)`,
`decideSuggestion`, `reopenStore`, `unpublishStore`, `unpublishTip`, `dismissFeedback` and the queries `targetFeedback(targetModule, targetId)`,
`reviewQueue(targetModule)`). Design: `brainstorms/2026-12-05-generic-feedback-design.md`; original spec for stores:
`brainstorms/2026-12-04-store-reports-and-suggestions-spec.md`.

- **Layout**: `core.ts` is the module-agnostic core (`createFeedback(deps)`: DynamoDB, notifier, clock and table names injected; it
  knows no store), `targets/adapter.ts` is the `FeedbackTargetAdapter` interface, `amplify/modules/stores/feedback-target.ts` is the Store adapter
  (closing, unpublishing with a reason, the owner's draft, favicon and screenshot refresh, URL rules, `reopenStore` / `unpublishStore`),
  `dispatch.ts` maps `event.fieldName` to a function, `handler.ts` wires AWS and lists the adapters, `resource.ts` grants/env and
  the rate-limit table. Tests: `reports.test.ts` (`npm run test:lambda -- feedback`). The pure shared code is Vue-free on purpose:
  generic limits, statuses and value rules in `src/modules/feedback/core.ts`; the store's reasons and `FIELD_SPECS` in
  `src/modules/stores/storeOptions.ts` (+ `utils/storeUrl.ts`); the Lambda, the frontend and the e2e mock
  (`src/testing/e2e-mock/feedback.ts`, `feedbackStore.ts`) all import them: never copy them.
- **Adding a module**: write an adapter in the module's own folder (`amplify/modules/<module>/feedback-target.ts`: load the
  target, owner, reasons, suggestible fields, what a confirmed report and an accepted suggestion do) and add its factory to
  `handler.ts`; an unknown `targetModule` is refused (`INVALID_INPUT`) and a module with no suggestible fields refuses every
  suggestion. Then register the frontend side (see the frontend instructions) and the same adapter in the e2e mock. Beyond the
  basics an adapter declares how its module differs from a store:
  - `staffOnly`: only Moderator/Admin decide its reports and read `targetFeedback` (the owner is refused, and is not told about
    a report: the staff alert `reportFiled` is the whole message). Tips and comments are like this (the tip adapter is
    `amplify/modules/tips/feedback-target.ts`: reports only, reasons from `src/modules/tips/tipFeedbackOptions.ts`, confirming records the
    decision or unpublishes with a reason: `Tip.published` false, `unpublishedReason`, `unpublishedNote`, `unpublishedAt`, an audit row, the author told).
    A moderator can also unpublish someone else's tip directly through `unpublishTip` (tip-adapter operation, like `unpublishStore`: a reason from `TIP_UNPUBLISH_REASONS` + optional note; the owner gives none and the banner fields are cleared).
    The comment adapter is `amplify/modules/comments/feedback-target.ts` (reasons `spam | harassment | inappropriate | personal_info |
    other` and the actions `delete | edit` from `src/modules/comments/commentFeedbackOptions.ts`): confirming with `delete` is the soft
    delete, with `edit` (+ `text`) replaces `content` and sets `editedByModeratorAt`, both in one transaction with their audit row;
    the author is told only what was done (`removedByModerator`, `editedByModerator`: the parent page + `commentId`), never that it was
    reported. Never the author's own comment; a deleted one cannot be reported; one the author deleted AFTER the report stays in the
    queue, `removed`, with the original (the `soft_delete` audit row) as `targetText`. The Lambda gets `dynamodb:Query` on the AuditLog table for that.
  - `onePerPerson`: one OPEN report per person per target, else `ALREADY_REPORTED` (checked before the hourly counter, so a
    repeat costs no budget). Off for the store: several reports on one store are normal.
  - `textActions`: the `confirmActions` that cannot be taken without a `text` (a comment's `edit`): INVALID_INPUT without one.
  - `subTargetReasons` + `loadSubTarget(targetId, subTargetId)`: reasons that point at a PART of the target (`Report.subTargetId`, the
    store's branch). Refused as INVALID_INPUT without a part that still exists; one open report per person per part
    (`ALREADY_REPORTED`); `reportChangesNothing(reason, live, subTarget)` also sees the part (a closed branch cannot be reported closed
    again). `confirmActionsFor(reason)` narrows the actions per reason. `onReportConfirmed` gets `subTarget`.
  - `prepareSuggestion({field, value, targetId, live, caller})` (async, optional): the ONE step between a cleaned value and the
    stored row, for a value that needs the outside world (a branch address against PDOK). Returns the value to KEEP plus
    `prepared` (stored on the `Suggestion`, handed back to `applySuggestion`), or `{error}` (`ALREADY_EXISTS | UNVERIFIABLE |
    UNAVAILABLE`). A prepared suggestion is applied from the stored value as it is. `onReportConfirmed` / `applySuggestion` may be async.
  - `confirmActions` + `confirmsWithoutTarget`: what `decideReport` accepts as `action` (a string of the module's own, anything
    else is `INVALID_INPUT`; none = "confirmed, nothing to do in the system") and `text` (the replacement text of an action that
    asks for one, at most `MAX_ACTION_TEXT_LENGTH`). The adapter's `onReportConfirmed({action, text, ...})` carries it out in the
    same transaction. The store's actions are its unpublish reasons.
  - `removed(live)` and the optional `inspectTarget(targetId, live)`: a report on a target that is gone for readers (no row, or a
    row that says so: a soft-deleted comment, a tip its author unpublished) stays in the queue and stays decidable (dismiss, or
    confirm WITHOUT action when `confirmsWithoutTarget`; an action on a removed target is `TARGET_NOT_FOUND`). Defining
    `inspectTarget` makes `reviewQueue` / `targetFeedback` load the live row of every reported target and add `removed` and the
    staff-only `targetText` (a comment's original, read from the audit log) to the `FeedbackItem`s; without it nothing is loaded
    and the items stay as they were (the store). `targetText` never goes into a notification.
  - `mayFile(live, {staff, owned})`: false for owners keeps an author from reporting their own content.
- **Who decides**: staff decide store reports and suggestions (`staffOnly`); store owners cannot file or read their store's feedback.
  The FIRST decision wins (conditional write on `status = open`, else `ALREADY_DECIDED`). `AWSJSON` values
  (`proposedValue`, `baseValue`) travel as JSON strings.
- **What deciding does (store adapter)**: accepted suggestion = live `Store` field changes at once (a new `url` clears
  `websiteDownAt` and refreshes favicon + screenshot); the owner's `Draft` is patched only if its value for that field is
  untouched, else `Draft.conflictFields` is set and the draft wins on the next Publish. Confirmed `closed` sets `closedAt` (store
  stays published); `duplicate`/`scam` unpublish with `unpublishedReason/Note/At` (+ `duplicateOfStoreId`); `website_dead` sets
  `websiteDownAt`.
- **Branches** (the store adapter): a branch report is a `Report` with a `subTargetId` (the `Location` id) and a reason
  `branch_closed | branch_wrong_address | branch_not_a_shop`. Confirming offers `close_branch` (only for `branch_closed`: the branch stays,
  `Location.closedAt` is set; when it was the LAST open branch and the store has no `url`, the store closes through the same closed-store
  steps, one transaction, `storeClosed` told) and `delete_branch` (soft delete, audit row), or nothing (confirmed, no system action).
  A suggested branch is a `Suggestion` on the field `locations`: the value text is what was typed ("1012JS 12 a"), `prepareSuggestion`
  looks it up (PDOK) and keeps the verified "Street 12a, City" with the address in `prepared`; accepting puts the `Location`
  (both public `suggestedBy` and `approvedBy` record the staff member; the staff-only audit retains the suggester). There is no reopen of a closed branch (a wrongly closed branch is deleted and re-added by staff).
  EVERY confirm (any module, any action, "nothing" included) can carry a moderator `note`: the engine stores it as the report's `decisionNote`.
- **Status fields on `Store`**: `closedAt`, `websiteDownAt`, `unpublishedReason`, `unpublishedNote`, `unpublishedAt`, `duplicateOfStoreId` are
  plain fields, set by the Lambda. They have NO field-level auth on purpose: once any field has its own rule the generated
  create resolver only allows the named fields, so a plain owner could no longer create a store (`tests/unit/schema-auth.test.ts`
  guards this). `screenshotRemovedAt` / `screenshotRemovedReason` (staff removed the website screenshot: the `store-screenshot` Lambda deletes
  `screenshots/<id>.jpg`, purges the CDN and blocks every capture until `allowStoreScreenshot`; a confirmed `screenshot` report does the same
  through the feedback Lambda, whose transaction writes the flag and which calls the Lambda's `{operation: 'purge'}`) follow the same rule; the
  `publicRead` resolvers drop `screenshotRemovedReason` for everyone but staff and the owner. The store's `id` is never client-supplied: the live row is created by the first draft save and the Draft points at it. ALL store unpublishes go through `unpublishStore`
  (a moderator needs a reason, an owner gives none); the banner counts only while `published === false`.
- **Limits**: 30 open items per person (owners and moderators acting on a target exempt), 30 sends per hour. `mayContribute(sub)`
  is the seam for the future ban system (always true today).
- **Expected refusals are data** (`INVALID_INPUT | TARGET_NOT_FOUND | NOT_FOUND | NO_CHANGE | RATE_LIMITED | TOO_MANY_OPEN |
  ALREADY_DECIDED | ALREADY_REPORTED | NOT_ALLOWED | ALREADY_EXISTS | UNVERIFIABLE | UNAVAILABLE`); refused callers throw `ForbiddenError`.
- **Notifications**: `notify()` with the types `reportFiled`, `suggestionFiled` (staff) and
  `reportDecided`, `suggestionDecided` (the author); store owners receive no feedback alerts. Types are declared per module through `feedbackNotificationTypes()`
  (`src/modules/feedback/notificationTypes.ts`), plus the store-only `unpublished`, `storeClosed`, `storeReopened`
  (`src/modules/stores/notifications.ts`). Params are codes and ids only (the client resolves names from the target id); decided
  items `markHandled()`.
- **Search**: `search(query, includeClosed)` leaves closed stores out unless asked; hits of closed stores carry `closed: true`.
- **Indexes**: `reportsByTargetId`, `suggestionsByTargetId`, `reportsByOwner`, `suggestionsByOwner` (the open-item limit), `reportsByStatus`, `suggestionsByStatus` (the review queue); constants in `core.ts`.

Default auth mode: `apiKey` (public reads). Writes require authenticated users. Admin group has full access.

**Request-shape limits** (`amplify/modules/generic/requestLimits.ts`, wired in `backend.ts`, pinned by `tests/unit/request-limits.test.ts`): the API key is in the
frontend bundle, so one request may not ask for too much. API-wide: `queryDepthLimit` 8 and `resolverCountLimit` 50 (300 aliases in one request are refused; a field with its
own resolver, like a relation in a selection set, counts one per row, so select relations sparingly). API key callers only: a generated `list*` query's `limit` is lowered
to 1000 by a JS function spliced before the data resolver (same escape hatch as the audit stamp). These do NOT limit how many requests a client sends: that needs a rate limit
in front (WAF or Cloudflare, see `todo.md`).

## Authorization Rules — Critical Pitfalls

**Field-level auth + required fields:** When ANY field has `.authorization()`, ALL `.required()` fields on that model
MUST also have field-level auth rules with at least read permissions — use `.to(['read', 'delete'])` explicitly on
required fields. A bare `allow.owner().identityClaim('sub')` without `.to()` does NOT satisfy this requirement.
Exception: custom identifier fields (`.identifier(['fieldName'])`) cannot have `.authorization()` at all — models using
a custom identifier (e.g. `userId`) must keep `owner: a.string()` plain.

**Preventing owner reassignment:**

```ts
owner: a.string().authorization(allow => [allow.owner().to(['read', 'delete'])])
```

Only works on models with no required fields (or where all required fields also have field-level auth).

**Storage — duplicate group access:** Specifying the same group in multiple `allow.groups([...])` rules on the same path
causes `InvalidStorageAccessDefinitionError`. Combine into one rule.

**Storage — per-user paths:** `{entity_id}` is enforced per user ONLY by `allow.entity('identity')`; in guest, authenticated and
`allow.groups` rules it becomes `*`, so those rules must never carry `write`/`delete` on a member-owned path. A user in a
Cognito group (every member is in `User`) assumes the GROUP role, which `allow.entity` never reaches: the per-user
write/delete for group roles is the CDK policy in `amplify/modules/generic/storage/member-access.ts`. The folder is the Cognito identity
POOL id (`fetchAuthSession().identityId`), not the user pool `sub`; layout in `amplify/modules/generic/shared/member-keys.ts`
(`profile-pics/{identityId}/`, `public/tips/images/{identityId}/`). A path with `{entity_id}` cannot sit under another
rule's path (no `public/*`). `tests/unit/storage-access.test.ts` guards all of this.

**Storage syntax:** `allow.guest` and `allow.authenticated` are PROPERTIES (no parentheses) in storage rules. In data
rules, `allow.guest()` is a METHOD (with parentheses). Mixing causes TypeScript errors.

**Public read must also grant signed-in users:** the data gateway (`useData`) sends every signed-in call as `userPool`, never as the API key.
A model with `allow.publicApiKey().to(['read'])` therefore needs `allow.authenticated().to(['read'])` next to it, otherwise a
signed-in reader gets "Not Authorized" on a list that a guest can read (empty tag pickers, "Anoniem" authors).
`tests/unit/schema-auth.test.ts` (`user` column) guards it.

## Lambda errors

- **Handled failures** (a `catch` that does not rethrow) call `reportError(error, {handler, stage, ...})` from
  `amplify/modules/generic/shared/sentry.ts`. Never `console.error` or `captureException` by hand: `reportError` ALWAYS writes one
  structured JSON line to CloudWatch (`event: "handled_error"`, scrubbed context, the error's name, message and stack),
  on every branch, and also sends to Sentry where it is switched on.
- **Sentry is production only**: `SENTRY_ENABLED` is `true` only for the `main` branch (`amplify/backend.ts`); sandboxes
  and other branches log to CloudWatch only.
- **Uncaught errors** need no call: Lambda logs them to CloudWatch itself, and `withSentry(handler)` (wrap every handler)
  reports them to Sentry on production.
- Rejections that are the expected outcome of bad input (a bad URL, a refused Turnstile token) are not errors: return the
  rejection, or `console.warn`.

## Refused callers (403)

A Lambda that refuses a caller (not signed in, not the owner, wrong group) throws `ForbiddenError` from
`amplify/modules/generic/shared/forbidden.ts` and wraps its handler: `withSentry(withForbiddenLogging('operationName', rawHandler))`.
The wrapper writes one JSON line to CloudWatch (`event: "authorization_denied"`, operation, the caller's Cognito `sub`
and groups, a reason code, the targeted id) and rethrows, so the client still gets the error. Sentry's `beforeSend`
drops `ForbiddenError`: a correct refusal is not a bug. Never put names, emails, request bodies or user text in the
details. Find them with the Logs Insights filter `@message like /authorization_denied/`. Refusals made by Amplify's own
rules inside AppSync (owner/group/field rules) never reach a Lambda and are not logged.

## Site metrics (the Metrics module)

`amplify/modules/metrics/`: admin-only dashboard figures and storage usage. Spec: `brainstorms/2026-12-06-site-metrics.md`.

- `metrics` Lambda (`recordItemView` public, `adminMetrics` Admin + Moderator, `storageMetrics` Admin) answers JSON strings (`a.json()`).
- Counters live in the singleton `MetricsTable` (plain CDK, pk/sk, helpers in `generic/shared/metric-counters.ts`): `DAY#<d>` / `ITEM#<Entity>#<id>` (views, favouriteAdds, favouriteRemoves), `DAY#<d>` / `GROUP#<g>` (joins, leaves), `STORAGE#DAY`, `STORAGE#CURRENT`. Aggregates only, no member ids.
- `metrics-collector`: DynamoDB stream on TipFavourite / StoreFavourite. `set-own-group` bumps group joins and leaves. `storage-metrics`: daily schedule, lists the bucket, reads each file's `uploader` S3 metadata (HeadObject) and maps tip images to tips. Every upload sets `metadata.uploader` = user pool sub (`uploaderMetadata()` on the client, `Metadata` in Lambdas); the resize Lambda copies it to the variants. Client-set, so forgeable inside the own folder: fine for stats. Files without it show as unknown member.
- `recordItemView` skips staff and unpublished or deleted items. Group opt-ins do not count as "active contributors" (no member ids, Cognito has no join dates).
- Response shapes are shared with the frontend in `src/modules/metrics/types.ts`. A new counter goes through `bumpItem` / `bumpGroup`.

## Search Lambda (Python)

`amplify/modules/generic/search/` is the one Python Lambda: Python 3.13 on arm64, tantivy for the index, pure logic in
`search_core/` (no AWS in it), wiring in `handler.py`. It backs the `search` query (apiKey + userPool); the content tables
are only read, and the rate-limit counters live in a plain CDK table (`SearchRateLimit`, TTL on `expiresAt`) created in
`resource.ts`, not an Amplify model.

- **Tests**: `just test-search` (pytest in a venv under `node_modules/.cache`). CI runs them only when something under
  `amplify/modules/generic/search/` changes (`.github/workflows/search-lambda.yml`); Dependabot watches its `requirements.txt` (pip).
- **Bundling** (`fn.ts`) runs `python3 -m pip install` for Linux arm64 wheels, no Docker: `ampx sandbox` and the Amplify build
  need `python3` with pip (`amplify.yml` checks it). Keep the Python version in `fn.ts` and the workflow in step.
- **Errors**: `search_core/report.py` is the Python `reportError` (same `handled_error` line, Sentry on production). Expected
  refusals (too short, too long, rate limited) are RETURNED in the result (`error`, `retryAfter`), never thrown.
- **Authors and images**: a tip hit has `author` (nickname, else username of the profile whose `userId` is the tip's `owner`;
  absent when that profile is gone). A store hit's `imageKey` is its favicon, never the screenshot.
- **Hits** carry raw facts of the row (store: `priceRange`, `shippingTime`, `shipFrom`; tip: `skillLevel`, `timeRequired`,
  `budgetImpact`, `readingMinutes`; only fields that have a value) next to title/subtitle/excerpt, and `excerpt` is the passage of the text around
  the query words (`snippet_of` in `search_core/text.py`), the start of the text when no word is in it. Facts are listed in
  `documents.py` and in the `SearchHit` custom type of `amplify/modules/generic/data.ts`: add both together.
- **Branch cities**: `load_index` also scans the `Location` table (`LOCATION_TABLE_NAME`) and groups the cities of non-deleted
  branches per store; they are matched on (`match_body`), and a store without a website uses the first city as `subtitle`.
- **Visibility** lives in `search_core/visibility.py` (public: live rows; Admin/Moderator: also unpublished and deleted;
  `SOURCE_GROUPS` is where a future group-gated module is declared).

## Notifications

Spec: `brainstorms/2026-12-04-notification-system.md`. Producers call `notify()` / `markHandled()` (`amplify/modules/generic/shared/notify.ts`,
typed from the modules' `src/modules/<feature>/notifications.ts` declarations) and never write a `Notification` row: the bus ->
queue -> `notifications` Lambda validates, applies the recipient's switches and writes rows through an IAM-signed AppSync
mutation (a direct DynamoDB write would not fire the browser's subscriptions). A producer Lambda declares `notifies: true` in its
`defineModule` (`backend.ts` runs `allowNotifying` for every module that does). Comment notifications come from the Comment table stream (`comment-notifier`, INSERT
only); the who-hears-what rule is `src/modules/comments/notificationRequests.ts`, shared with the e2e mock. Upvote and
favourite milestones and "featured" come from the Vote, TipFavourite, StoreFavourite and FeaturedCosplay streams
(`engagement-notifier`; rules in `src/modules/notifications/engagement.ts`, ladders in `milestones.ts`). Counts use the
explicitly named indexes `votesByTipId`, `votesByStoreId`, `tipFavouritesByTipId`, `storeFavouritesByStoreId`. A request that
must be sent at most once carries a `dedupeKey` (row id = hash of key + recipient, instead of the event id).

## Two-step verification (MFA)

Spec: `brainstorms/2026-12-09-mfa.md`. TOTP only (SMS costs money); the pool is `multifactor: OPTIONAL` because Cognito cannot require
MFA per group. The staff rule lives in ONE pure file, `amplify/modules/users/auth/mfa.ts` (`mayHoldStaffRole`, `staffGroupsToRevoke`): Admin and
Moderator need TOTP unless the account has no password (`custom:passwordSetAt`: a Google/Discord-only account).

- **Promotion**: `set-user-group` refuses a staff group with `ForbiddenError('MFA_REQUIRED')` (the admin page matches on the text).
- **Turn-off**: the `mfa` Lambda (`disableOwnMfa`, `resetUserMfa`; Admin only, never on self) calls `AdminDeleteSoftwareToken`, revokes staff groups,
  signs a reset or demoted user out everywhere, writes `AuditLog` rows (`UserMfa`, `UserGroup`) and emails the owner. Enrolling is done by the client
  against Cognito directly (`useTotp`); Cognito keeps ONE authenticator per user.
- **Backstop** (off until `STAFF_MFA_ENFORCED` in `mfa.ts` is `true`: flip it only after every current Admin/Moderator with a password has TOTP): `post-authentication` removes a staff role at sign-in when TOTP is gone (turned off through the Cognito API). It lives in the auth
  stack and cannot reach the data tables, so `Profile.publicGroups` may lag until the next group sync.
- A token trigger cannot do this: Amplify sends the ACCESS token to AppSync and editing it needs a paid Cognito feature plan.

## Closed beta: invites

- `BETA` (`amplify/modules/generic/shared/config.ts`) is the only switch: invite requirement, beta texts, `noindex`. `false` + deploy
  opens registration; the next `cleanup-unfinished-signups` run then deletes all invite rows
- Rules live in `amplify/modules/users/invites/`: `invite-code.ts` (format, shared with the frontend), `invite-store.ts` (reserve, redeem,
  revoke: conditional writes only), `invites-table.ts` (table in the auth stack; triggers get access through `allowInvites()`)
- One code = one account. `pre-signup` reserves, `post-confirmation` redeems; `claimNativeUsername` does both for Google / Discord
- `checkInvite` is public and only informs; the Lambdas above decide. `listInvites`, `createInvite`, `revokeInvite`: Admin

## Lambda Triggers

Post-authentication trigger at `amplify/modules/users/functions/post-authentication/` — updates `lastLogin` on Profile.

Functions defined with `defineFunction`, wrapped in `defineModule` and listed in their module's `index.ts`; `backend.ts` registers them
via `defineBackend()`. IAM grants live in the module's own `postInit`.

## Environment Variables (Lambda)

Lambdas receive runtime values as **env vars** injected in `postInit` — never via SSM for internal config:

- `USER_POOL_ID` → `backend.auth.resources.userPool.userPoolId` (set on `setUserGroup`, `setOwnGroup`, `listGroupMembers`, `cleanupUnfinishedSignups`)
- `PROFILE_TABLE_NAME` → `backend.data.resources.tables['Profile'].tableName` (set on `cleanupUnfinishedSignups`)
- `PROFILE_TABLE` → `backend.data.resources.tables['Profile'].tableName` (set on `welcome-email`, `metrics`, `storage-metrics`, `audit-stream`, `link-preview`, `search`, and `setUserGroup`/`setOwnGroup` for `syncPublicGroups`, which mirrors the caller's/target's badge/pill-worthy Cognito groups onto `Profile.publicGroups` after every change — see `auth/cognitoGroups.ts`)
- `STORE_TAG_CATEGORY_TABLE`, `STORE_TAG_TABLE`, `TIP_TAG_CATEGORY_TABLE`, `TIP_TAG_TABLE` → the matching `backend.data.resources.tables[...]` table names (set on `seedData`, the manually started seed run, see `generic/seed-data/README.md`)
- `STORE_TAG_TABLE`, `TIP_TAG_TABLE`, `STORE_TABLE`, `TIP_TABLE`, `DRAFT_TABLE`, `SUGGESTION_TABLE`, `MATERIAL_MAPPING_TABLE`, `AUDIT_TABLE` → the same way on `tagAdmin` (merging and deleting tags, see `generic/tag-admin/README.md`)

Add new env vars in the module's `postInit` with `lambda.addEnvironment(key, value)`. Values are CDK tokens — resolved
at deploy time, isolated per environment automatically.
