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
