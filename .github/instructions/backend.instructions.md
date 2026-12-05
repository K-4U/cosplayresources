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

Lambdas reach DynamoDB through `amplify/modules/generic/shared/dynamo.ts` (the shared DocumentClient service: `get`, `put`,
`update`, `delete`, `query`, `count`, `scan`, `transactWrite` with the step builders, `isConditionFailed`,
`isTransactionCancelled`), never with raw `@aws-sdk/client-dynamodb` commands.

## Data Schema Models

Current models: `Profile`, `ModuleSettings`, `Store`, `Tip`, `NewsItem`, `Draft`, `Comment`, `Vote`, `TipFavourite`,
`StoreFavourite`, `AuditLog`, `StoreTag`, `TipTag`, `MaterialMapping`, `FeaturedCosplay`, `Location`, `LocationSuggestion`,
`LocationFlag`, `Report`, `Suggestion`.

`Draft` is the ONE generic working-copy model (`entityType` + `entityId` identifier, JSON `payload`, `assetKeys`, `isNew`,
`owner`) behind every draftable entity (tips, stores, news). It has **no public read**: an item that was never published
exists only as a `Draft`, so it is invisible to the API key. The live row (`Tip`, `Store`, `NewsItem`) is created on first
publish with the same id. A new draftable entity needs **no schema change** (see "Drafts" in the frontend instructions).
`published` on a live row is only for taking a once-live item offline; those rows stay API-readable (accepted gap).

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

`Location` (an approved shop address / branch of a store, public read), `LocationSuggestion` (pending or rejected, readable by
the suggester and staff) and `LocationFlag` (readable by the flagger and staff) have raw create/update/delete disabled:
every write goes through the `store-locations` Lambda (`amplify/modules/stores/functions/store-locations/`), behind seven custom mutations
(and the read-only query `lookupAddress`, the address preview while typing: signed-in, 240 per hour; `addLocation`, `reviewLocation`, `removeLocation`, `removeSuggestion`, `flagLocation`, `resolveFlag`, `removeStoreLocations`).
Spec: `brainstorms/2026-12-04-store-locations-spec.md`.

- **Layout**: `locations.ts` is the pure core (DynamoDB, the `Geocoder`, the clock and the table names are injected),
  `pdok.ts` the ONLY file that knows PDOK (query, response parsing; `centroide_ll` is longitude first), `handler.ts` only
  wires and dispatches on `event.fieldName` (Amplify hands a custom mutation's Lambda `{typeName, fieldName, arguments, identity}`, NOT the AppSync event: there is no `event.info`), `resource.ts` the IAM grants, env vars and the `StoreLocationsRateLimit`
  counter table. Tests: `locations.test.ts` (`node:test` with an in-memory fake DynamoDB: `npm run test:lambda -- store-locations`).
- **Ownership is decided server-side**: the caller owns a store when the live `Store.owner` or the `Draft` row (`entityType`
  `Store`) `owner` equals their Cognito `sub`; Moderator/Admin come from the identity's groups. Owner/Moderator/Admin writes
  a `Location` directly; anyone else a `LocationSuggestion` (`pending`). Approve is ONE transaction (put Location, delete
  suggestion, audit); reject needs a reason (`duplicate | not_a_shop | wrong_address | other`) and keeps the row.
  `removeLocation` soft-deletes (`deletedAt`) and resolves the open flags; a flag row's id is `<locationId>_<sub>`, which is
  what makes it one open flag per user per location.
- **Expected refusals are data**: `LocationResult.error` is `INVALID_POSTCODE | INVALID_HOUSE_NUMBER | INVALID_ADDITION |
  INVALID_INPUT | STORE_NOT_FOUND | DUPLICATE | ADDRESS_NOT_FOUND | LOCATION_NOT_FOUND | RATE_LIMITED (+ retryAfter) |
  LOOKUP_FAILED` (PDOK down: `reportError`, never thrown). Limits: 20 pending suggestions per user, 30 `addLocation` calls
  per user per hour. Refused callers throw `ForbiddenError`.
- **Audit**: `AuditLog` rows with `entityType: 'Store'`, `entityId` = the store, `field: 'location'`, `newValue` "street number, city".
- **Indexes**: queries by `storeId` use the Amplify-generated GSI names `locationsByStoreId` / `locationSuggestionsByStoreId`
  (constants in `locations.ts`). `LocationFlag` and the per-user pending count have no index and use a filtered scan (tiny
  tables); add an index in the schema and switch the helper if they ever grow.

## Reports and suggested edits (the Feedback module)

`Report` (a report on a target: for stores `closed | duplicate | scam | website_dead | other`) and `Suggestion` (a suggested new
value for ONE field of the target) are module-agnostic: every row names its `targetModule` (`Store`) and `targetId`. Raw
create/update/delete are disabled and the rows are readable by their author, Moderators and Admins: every write goes through the
`feedback` Lambda (`amplify/modules/feedback/functions/feedback/`), behind nine operations (`reportTarget`, `suggestEdit`, `decideReport`,
`decideSuggestion`, `reopenStore`, `unpublishStore`, `dismissFeedback` and the queries `targetFeedback(targetModule, targetId)`,
`reviewQueue(targetModule)`). Design: `brainstorms/2026-12-05-generic-feedback-design.md`; original spec for stores:
`brainstorms/2026-12-04-store-reports-and-suggestions-spec.md`.

- **Layout**: `core.ts` is the module-agnostic core (`createFeedback(deps)`: DynamoDB, notifier, clock and table names injected; it
  knows no store), `targets/adapter.ts` is the `FeedbackTargetAdapter` interface, `targets/store.ts` is the Store adapter (closing,
  unpublishing with a reason, the owner's draft, favicon and screenshot refresh, URL rules, `reopenStore` / `unpublishStore`),
  `dispatch.ts` maps `event.fieldName` to a function, `handler.ts` wires AWS and lists the adapters, `resource.ts` grants/env and
  the rate-limit table. Tests: `reports.test.ts` (`npm run test:lambda -- feedback`). The pure shared code is Vue-free on purpose:
  generic limits, statuses and value rules in `src/modules/feedback/core.ts`; the store's reasons and `FIELD_SPECS` in
  `src/modules/stores/storeOptions.ts` (+ `utils/storeUrl.ts`); the Lambda, the frontend and the e2e mock
  (`src/testing/e2e-mock/feedback.ts`, `feedbackStore.ts`) all import them: never copy them.
- **Adding a module**: write an adapter in `targets/<module>.ts` (load the target, owner, reasons, suggestible fields, what a
  confirmed report and an accepted suggestion do) and add its factory to `handler.ts`; an unknown `targetModule` is refused
  (`INVALID_INPUT`) and a module with no suggestible fields refuses every suggestion. Then register the frontend side (see the
  frontend instructions) and the same adapter in the e2e mock.
- **Who decides**: the target's owner (adapter `ownerOf`; for a store the live `Store.owner` or `Draft.owner`) or any
  Moderator/Admin; the FIRST decision wins (conditional write on `status = open`, else `ALREADY_DECIDED`). `AWSJSON` values
  (`proposedValue`, `baseValue`) travel as JSON strings.
- **What deciding does (store adapter)**: accepted suggestion = live `Store` field changes at once (a new `url` clears
  `websiteDownAt` and refreshes favicon + screenshot); the owner's `Draft` is patched only if its value for that field is
  untouched, else `Draft.conflictFields` is set and the draft wins on the next Publish. Confirmed `closed` sets `closedAt` (store
  stays published); `duplicate`/`scam` unpublish with `unpublishedReason/Note/At` (+ `duplicateOfStoreId`); `website_dead` sets
  `websiteDownAt`.
- **Status fields on `Store`**: `closedAt`, `websiteDownAt`, `unpublishedReason`, `unpublishedNote`, `unpublishedAt`, `duplicateOfStoreId` are
  plain fields, set by the Lambda. They have NO field-level auth on purpose: a store is created with an explicit `id` (the
  draft's), and once any field has its own rule the generated create resolver only allows the named fields, so a plain owner
  gets "Unauthorized on [id]" (`tests/unit/schema-auth.test.ts` guards this). ALL store unpublishes go through `unpublishStore`
  (a moderator needs a reason, an owner gives none); the banner counts only while `published === false`.
- **Limits**: 30 open items per person (owners and moderators acting on a target exempt), 30 sends per hour. `mayContribute(sub)`
  is the seam for the future ban system (always true today).
- **Expected refusals are data** (`INVALID_INPUT | TARGET_NOT_FOUND | NOT_FOUND | NO_CHANGE | RATE_LIMITED | TOO_MANY_OPEN |
  ALREADY_DECIDED | NOT_ALLOWED`); refused callers throw `ForbiddenError`.
- **Notifications**: `notify()` with the types `reportFiled`, `suggestionFiled` (staff), `reportReceived`, `suggestionReceived`
  (the owner) and `reportDecided`, `suggestionDecided` (the author), declared per module through `feedbackNotificationTypes()`
  (`src/modules/feedback/notificationTypes.ts`), plus the store-only `unpublished`, `storeClosed`, `storeReopened`
  (`src/modules/stores/notifications.ts`). Params are codes and ids only (the client resolves names from the target id); decided
  items `markHandled()`.
- **Search**: `search(query, includeClosed)` leaves closed stores out unless asked; hits of closed stores carry `closed: true`.
- **Indexes**: `reportsByTargetId`, `suggestionsByTargetId` (constants in `core.ts`).

Default auth mode: `apiKey` (public reads). Writes require authenticated users. Admin group has full access.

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

## Lambda Triggers

Post-authentication trigger at `amplify/modules/users/functions/post-authentication/` — updates `lastLogin` on Profile.

Functions defined with `defineFunction`, wrapped in `defineModule` and listed in their module's `index.ts`; `backend.ts` registers them
via `defineBackend()`. IAM grants live in the module's own `postInit`.

## Environment Variables (Lambda)

Lambdas receive runtime values as **env vars** injected in `postInit` — never via SSM for internal config:

- `USER_POOL_ID` → `backend.auth.resources.userPool.userPoolId` (set on `setUserGroup`, `cleanupUnfinishedSignups`)
- `PROFILE_TABLE_NAME` → `backend.data.resources.tables['Profile'].tableName` (set on `cleanupUnfinishedSignups`)

Add new env vars in the module's `postInit` with `lambda.addEnvironment(key, value)`. Values are CDK tokens — resolved
at deploy time, isolated per environment automatically.
