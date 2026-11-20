---
applyTo: "backend/**,infra/**,pom.xml,scripts/**"
---

# Backend Architecture (Quarkus on Lambda + CDK Java)

## Layout

| Path                     | What                                                                                     |
|--------------------------|------------------------------------------------------------------------------------------|
| `pom.xml` (root)         | Maven aggregator: `./mvnw verify` builds and tests `backend/` and `infra/`               |
| `backend/core`           | Plain Java (no Quarkus): model records, authorization, services, trigger logic, tests    |
| `backend/api`            | `quarkus-amazon-lambda-http` REST API → `api/target/function.zip`                        |
| `backend/functions`      | `quarkus-amazon-lambda` `@Named` handlers → `functions/target/function.zip`              |
| `backend/featured-resize`| Node 22 / TypeScript: the one non-Quarkus function (featured photo resize with sharp); tests via `npm run test:lambda` |
| `backend/api-routes.json`| Which GET routes need a token at API Gateway (read by infra, checked by a test)          |
| `infra/`                 | AWS CDK (Java): one thin stack per environment composing L3 constructs (see below)       |
| `scripts/migrate-data.mjs` | One-off copy from the old Amplify tables (dry run by default)                          |

`api` and `functions` are separate modules on purpose: Quarkus fails the build ("Multiple handler classes") when
`quarkus-amazon-lambda-http` and custom `RequestHandler` classes share one application.

## Lambda functions

| Function            | Package     | Handler (`QUARKUS_LAMBDA_HANDLER`) | Trigger                         |
|---------------------|-------------|------------------------------------|---------------------------------|
| `Api`               | api         | – (HTTP)                           | HTTP API, all `/api/*` except account |
| `Account`           | api         | – (HTTP)                           | HTTP API, `/api/account/*`      |
| 7 Cognito triggers  | functions   | `preSignUp`, `postConfirmation`, … | User pool                       |
| `CleanupUnfinishedSignups` | functions | `cleanupUnfinishedSignups`    | EventBridge, daily              |
| `Screenshot`        | functions   | `screenshot`                       | Store table stream + async invoke |
| `FeaturedResize`    | featured-resize (Node 22, arm64) | `index.handler`       | EventBridge: S3 "Object Created" under `featured/originals/` |

- `FeaturedResize` is not Quarkus: WebP output needs libvips, which comes from the sharp layer
  (`infra/layers/sharp`, built by `scripts/build-sharp-layer.mjs` on `npm install`). esbuild bundles
  `backend/featured-resize/src/handler.ts` during synth (locally, Docker fallback). It validates and resizes an
  uploaded original to `featured/resized/{480|960|1600}/{id}/{version}.webp`, promotes `pendingUpload` to
  `imageVersion` with a conditional DynamoDB update, and removes older versions. The key layout exists three times
  (`FeaturedKeys` in core, `featured-resize/src/featured-keys.ts`, `frontend/src/utils/featuredKeys.ts`): change all.
- Same zip, different role: only `Account` may call `cognito-idp:Admin*` and SES. Keep Cognito work there.
  It may also write `profile-pics/*`, for the server-side social-avatar import (`ProviderAvatarImporter`: URL from the
  caller's Cognito `picture`, provider host allowlist, image types only, 5 MB cap).
- SnapStart is on for the HTTP functions and triggers. SnapStart only applies to **published versions**, so every
  integration/trigger targets the `live` alias (`JavaFunction.live()`) — never the function itself.
- Lambda handler string for both packages: `io.quarkus.amazon.lambda.runtime.QuarkusStreamHandler::handleRequest`.

## Models and authorization

- **Single source of truth: the records** in `backend/core/.../model/dto/`. `<Model>Input` defines the fields, their
  types and which are required (`@Schema(required = true)`); `<Model>` is the response (input fields plus
  `createdAt`/`updatedAt`). `ModelDef` reads the input record by reflection; `Models.java` adds key, indexes and rules.
  `ModelRecordsTest` pins the fields and required flags ported from Amplify.
- Rules (`ModelDef`): `publicRead()` (anyone may read), `ownerRule()` (token `sub` == item `owner`),
  `moderatorWrite()`, `moderatorRead()`. Admin always has full access.
- All decisions go through `AccessPolicy` — pure functions, unit-tested in `AuthorizationTest`. Never put an
  authorization check anywhere else.
- Non-admins can never set or change `owner` to someone else, nor create a Profile/UserSettings row for another
  `sub`.
- `FeaturedCosplay` has no raw `DELETE` (`ModelDef.withoutDelete()`, also left out of the OpenAPI document): removal is
  `POST /api/ops/remove-featured-cosplay` (Admin + Moderator), which purges the entry's S3 objects, invalidates the CDN
  and deletes the row last (`FeaturedCleanup`). Its nested JSON fields (`cosplayer`, `photographer`, `pendingUpload`)
  are shape-checked by `FeaturedCosplayRules`; `active` defaults to `false` (`ModelDef.defaultValue`).
- **Adding a model**: write `<Model>` + `<Model>Input` records, add a `ModelDef` to `Models.ALL`, add a
  `<Model>Endpoint extends ModelEndpoint<Model, ModelInput>` in `backend/api/.../models/`, a `TableSpec` in
  `Data.TABLES` (infra) and its path to `api-routes.json` if it is not publicly readable. Then
  `just backend && just api-types`. `AuthorizationTest` fails when the registry and route file disagree.

## OpenAPI and the frontend types

- SmallRye generates `backend/api/target/openapi/openapi.json` from the endpoint classes and records at build time;
  `just api-types` turns it into `frontend/src/api/openapi.d.ts` with `openapi-typescript`.
- `ModelSchemaFilter` only adds what records cannot express: response fields are always present and may be null
  (except key, required fields and timestamps), list pages have a nullable `nextToken`, create returns 201.
- Create/update bodies are read by `ModelInputReader`, which keeps the raw JSON object (`RawJsonBody`) so an update
  can tell an omitted field from an explicit `null`. `CrudService` validates that object against the `ModelDef`.

## Identity

- API Gateway's JWT authorizer validates the Cognito **access** token. The functions only read the claims from the
  event (`CallerResolver`): `sub`, `username`, `cognito:groups`.
- Public GET routes have no authorizer, so they never see claims — a route that must know the caller needs to be
  covered by `api-routes.json` (GET) or be a write (always authorized).
- Quarkus' built-in Lambda security is off (`quarkus.lambda-http.enable-security=false`): it only recognises ID
  tokens.

## Configuration

- Lambdas get table names (`TABLE_<MODEL>`), `USER_POOL_ID`, `BUCKET_NAME` etc. as env vars set in the stack.
  Never look resources up at runtime.
- Secrets: Google OAuth in Secrets Manager (resolved by CloudFormation), Turnstile in SSM `/turnstile/*`. Never put
  secret values in code, context or env vars.
- Sentry: `Telemetry.capture(...)`; only active when `SENTRY_ENABLED=true` (env=prod) and a DSN is set.

## Infrastructure layout (`infra/src/main/java/nl/cosplayresources/infra/`)

| Class | Level | What |
|---|---|---|
| `CosplayResourcesStack` | stack | Composes the constructs below and publishes the outputs. No resources of its own. |
| `constructs/JavaFunction` | extends L2 `Function` | Quarkus handler, Java 21, `QUARKUS_LAMBDA_HANDLER`, Sentry/JVM env, 1-week log group, optional SnapStart, `live()` alias |
| `constructs/Data` | L3 | 16 tables + AuditLog indexes + Store stream; `table(model)`, `tableEnvironment()`, `grantReadWriteData()` |
| `constructs/Assets` | L3 | upload bucket + CDN (`featured/originals/*` blocked at the edge and by a bucket policy, `featured/resized/*` cached a year), bucket events to EventBridge; `grantUpload()`, `grantDelete()`, `grantFeatured()`, `grantInvalidate()` |
| `constructs/FeaturedImages` | L3 | resize function (Node 22 arm64 + sharp layer), EventBridge rule, `featured/*`-scoped grants; demo images in `dev` |
| `constructs/Auth` | L3 | user pool, groups, Google (+ Discord OIDC with `-c discord=true`), app client, domain, 7 trigger functions; `grantUserAdministration()` |
| `constructs/Api` | L3 | HTTP API, JWT authorizer, `Api` + `Account` functions, routes from `api-routes.json` |
| `constructs/StoreScreenshots` | L3 | screenshot function, Chromium layer, Store stream; `grantInvoke()` |
| `constructs/CleanupJob` | L3 | daily cleanup function + schedule |
| `constructs/TagSeed` | L3 | custom resources writing `infra/seed/*.json`; `FeaturedCosplay.json` only in `dev` |
| `constructs/WebHosting` | L3 | site bucket + CloudFront with SPA fallback; builds `frontend/` (bundled `Asset`) and deploys it plus `config.json` with two `BucketDeployment`s |
| `constructs/BackendCode` | factory | Lambda `Code` for a backend module, built by CDK bundling (`mvnw package -pl <module> -am`, Docker fallback) |
| `constructs/LocalCommandBundling` | `ILocalBundling` | runs a build on this machine; CDK falls back to Docker when the tool is missing |

- Each construct takes a small `*Props` record and exposes only what others need. Cross-domain wiring goes through
  those methods (`data.grantReadWriteData(fn)`, `auth.grantUserAdministration(fn, ...)`), never through internals.
- Pass `this` as the scope of children. Construct ids are part of logical ids: never rename `Data`, `Assets`, `Auth`
  or their children. `CosplayResourcesStackTest` pins the user pool and group logical ids used by the import mapping.
- `infra/` tests (`./mvnw test`) use `software.amazon.awscdk.assertions.Template` and skip bundling
  (`aws:cdk:bundling-stacks` = `[]`), so they never run the Maven/npm builds.
- `cdk synth`/`deploy` build the backend and frontend through bundling (cached by source hash);
  `-c prebuilt=true` deploys existing `*/target/function.zip` and `frontend/dist` instead.
- `config.json` (written next to the app on every deploy) carries pool ids, API URL, CDN host, the Turnstile site
  key (SSM in prod), `socialProviders` (which social sign-in buttons the app shows; `discord` only with
  `-c discord=true`) and `maintenance` (`-c maintenance=true`).
- Social providers: the registry exists twice, `FederatedUsernames` (backend core) and
  `frontend/src/config/authProviders.ts`; a provider's Cognito name is also its federated username prefix.

## Infrastructure rules

- `cdk synth` only. Never `cdk deploy`, `cdk import` or anything that changes AWS — the user runs those from
  `docs/migration/cutover.md`.
- Stateful resources (tables, user pool, asset bucket) are `RETAIN` + deletion protection in prod.
- Do not rename construct ids of stateful resources: a new logical id means CloudFormation replaces the resource
  (a new user pool loses every user).
- Cognito user pool settings that cannot change after creation (sign-in aliases, custom attributes) must stay
  exactly as they are.

## Tests

- `backend/core` tests: authorization matrix, CRUD service, account linking against a fake Cognito, triggers, jobs.
- `backend/featured-resize`: `npm run test:lambda` (node:test on esbuild-bundled TypeScript; real sharp, fake AWS).
- `backend/api` / `backend/functions`: `@QuarkusTest` against the real HTTP / Lambda runtime with an in-memory store.
  No Docker or AWS needed (`quarkus.devservices.enabled=false`).
