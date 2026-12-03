---
applyTo: "amplify/**"
---

# Backend Architecture (Amplify Gen 2)

## AmplifyModule Pattern

**All Amplify resources MUST be wrapped in `defineModule()` from `amplify/AmplifyModule.ts`.** Never export a raw
`defineFunction` / `defineAuth` / `defineData` / `defineStorage` result directly.

```ts
// ✅ Correct
import {defineModule} from '../AmplifyModule'

export const myFunc = defineModule({
    name: 'myFunc',
    resource: defineFunction({name: 'my-func', entry: './handler.ts'}),
    postInit(backend) {
        // CDK wiring here — IAM grants, environment variables, etc.
        backend.data.resources.tables['Todo'].grantReadData(backend.myFunc.resources.lambda)
    },
})

// ❌ Wrong — never export the resource directly
export const myFunc = defineFunction({...})
```

Modules are registered in `amplify/backend.ts` by adding them to the `modules` array:

```ts
const modules: AmplifyModule[] = [auth, data, storage, myFunc, ...]
registerModules(modules)
const backend = defineBackend(Object.fromEntries(modules.map(m => [m.name, m.resource])) as any)
for (const mod of modules) mod.postInit?.(backend)
```

Use `getModule('name').getResource()` to reference another module's resource from within a `postInit` callback or
elsewhere in `amplify/`.

| File                              | Purpose                                                                |
|-----------------------------------|------------------------------------------------------------------------|
| `amplify/backend.ts`              | `defineBackend()` — wires all resources, grants Lambda IAM permissions |
| `amplify/auth/resource.ts`        | Cognito user pool, social login, triggers                              |
| `amplify/data/resource.ts`        | AppSync/DynamoDB schema, authorization rules                           |
| `amplify/storage/resource.ts`     | S3 bucket access rules                                                 |
| `amplify/functions/*/resource.ts` | Lambda function definitions                                            |

## Data Schema Models

Current models: `Profile`, `ModuleSettings`, `Store`, `Tip`, `NewsItem`, `Draft`, `Comment`, `Vote`, `TipFavourite`,
`StoreFavourite`, `AuditLog`, `StoreTag`, `TipTag`, `MaterialMapping`, `FeaturedCosplay`.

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

**Storage syntax:** `allow.guest` and `allow.authenticated` are PROPERTIES (no parentheses) in storage rules. In data
rules, `allow.guest()` is a METHOD (with parentheses). Mixing causes TypeScript errors.

## Lambda errors

- **Handled failures** (a `catch` that does not rethrow) call `reportError(error, {handler, stage, ...})` from
  `amplify/shared/sentry.ts`. Never `console.error` or `captureException` by hand: `reportError` ALWAYS writes one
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
`amplify/shared/forbidden.ts` and wraps its handler: `withSentry(withForbiddenLogging('operationName', rawHandler))`.
The wrapper writes one JSON line to CloudWatch (`event: "authorization_denied"`, operation, the caller's Cognito `sub`
and groups, a reason code, the targeted id) and rethrows, so the client still gets the error. Sentry's `beforeSend`
drops `ForbiddenError`: a correct refusal is not a bug. Never put names, emails, request bodies or user text in the
details. Find them with the Logs Insights filter `@message like /authorization_denied/`. Refusals made by Amplify's own
rules inside AppSync (owner/group/field rules) never reach a Lambda and are not logged.

## Lambda Triggers

Post-authentication trigger at `amplify/auth/post-authentication/` — updates `lastLogin` on Profile.

Functions defined with `defineFunction`, then registered in `amplify/backend.ts` via `defineBackend()`. IAM grants also
live in `backend.ts`.

## Environment Variables (Lambda)

Lambdas receive runtime values as **env vars** injected in `postInit` — never via SSM for internal config:

- `USER_POOL_ID` → `backend.auth.resources.userPool.userPoolId` (set on `setUserGroup`, `cleanupUnfinishedSignups`)
- `PROFILE_TABLE_NAME` → `backend.data.resources.tables['Profile'].tableName` (set on `cleanupUnfinishedSignups`)

Add new env vars in the module's `postInit` with `lambda.addEnvironment(key, value)`. Values are CDK tokens — resolved
at deploy time, isolated per environment automatically.
