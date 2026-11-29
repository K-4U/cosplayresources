# Amplify Gen 2 → Quarkus + CDK (Java): parity checklist

This file is the definition of done for the rewrite. Every row is something the Amplify backend did; each has a
target in the new stack and a status.

Status values:

- **covered** – implemented; where a test or build proves it, the proof is named.
- **covered (changed)** – implemented with a deliberate difference, explained in the row and in
  [Deliberate differences](#deliberate-differences).
- **decision** – needs an answer from you; see [Open decisions](#open-decisions). A default is implemented.
- **unverified** – implemented but could not be exercised from this machine (needs real AWS).

Nothing in this rewrite has been deployed or run against AWS. "covered" means code + local build/tests only.

## Summary and evidence (2026-11-29, synced with main up to c2e3991)

- **Rows:** 98. Covered: 86. Covered with a deliberate difference: 8. Unverified (code done, needs real AWS): 2 (screenshots D4, featured resize D8). Decision only: 2 (O4 CI/CD, O6 Discord, off by default). Decided: O1. Open decisions O2–O7 each have a default implemented.
- **Backend + infra:** `./mvnw verify` at the root passes: backend 79 tests (core 69, api 8, functions 2), infra 17.
  - `AuthorizationTest`: every rule in sections 1 and 4, plus a consistency check between `Models.java`, the route regex and `api-routes.json`; 16 models.
  - `CrudServiceTest`: owner, group, soft-delete, pagination, filter and index behaviour.
  - `FeaturedTest`: FeaturedCosplay rules (read/write, default, nested shapes, raw delete refused) and the cleanup operation (order, scope, idempotence, retry after a failed purge, id validation).
  - `AccountServicesTest`: every section 2 account operation against a fake Cognito, incl. no silent linking and the linked-provider list.
  - `TriggersAndJobsTest`: all seven Cognito triggers, the cleanup job, the audit logger, URL metadata, screenshots and Sentry scrubbing.
  - `ApiTest` (HTTP layer, incl. featured cosplay lifecycle and upload rules) and `HandlersTest` (Lambda runtime).
- **Resize function:** `npm run test:lambda` (root `npm install` first): 32 `node:test` tests with real sharp and a fake S3/DynamoDB/CloudFront (races, retries, EXIF, formats, loop guard).
- **Infra:** `cdk synth` passes for `env=dev`, `env=dev -c discord=true`, `env=prod` (with `certArn`), `env=prod -c customDomains=false` and `env=prod -c importUserPool=true` (run with `-c prebuilt=true -c skipChromiumLayer=true`, bundling the resize function with esbuild and using the built sharp layer).
  The 17 infra template-assertion tests check: pool/group logical ids pinned for the import, prod retention, routes vs `api-routes.json`, SnapStart only via aliases, Cognito admin only on the Account function, the web deployments and every `config.json` key, Discord off by default and opt-in, the featured CDN rules, the resize rule/function/grants, and demo content only in `dev`.
- **Bundled synth:** `cdk synth -c env=dev` built both Lambda zips with Maven and the frontend with npm (54 s; a second synth reused them in 12 s) when last run on 2026-11-14. After this sync only `-c prebuilt=true` synths were run (the checkout's `mvnw` is not executable on macOS, so the local Maven bundling could not start).
- **Frontend:** `npm run build` in `frontend/` passes, and so does a mock-mode build (`VITE_E2E_MOCK=true`). The Playwright suite itself was not run because it needs a Vite dev server.
- **Cutover order and commands:** `docs/migration/cutover.md`.

## 1. Data models

All tables: one DynamoDB table per model, on-demand billing, point-in-time recovery on, partition key as listed, no
sort key. `createdAt` / `updatedAt` (ISO-8601) are set by the API exactly as AppSync did. `__typename` is not written
any more (nothing reads it). REST base path `/api`. Every model exposes
`GET /` (list: `filter`, `limit`, `nextToken`, `sortDirection`), `GET /{id}`, `POST /`, `PATCH /{id}`, `DELETE /{id}`
(except FeaturedCosplay, which has no raw delete).

Authorization shorthand: **public** = no token needed (replaces the public API key); **owner** = token `sub` equals the
item's `owner`; **Mod** / **Admin** = `cognito:groups` contains `Moderator` / `Admin`.

| Model | Key | Fields | Relationships / indexes | Amplify rules | REST path | Enforced as | Status |
|---|---|---|---|---|---|---|---|
| Profile | `userId` | username, nickname, pronouns, bio, socialLinks (json), profilePic, owner | – | apiKey read; owner (sub) all; Admin all | `/api/profiles` | read public; create/update/delete owner or Admin | covered |
| UserSettings | `userId` | themeMode, defaultPage, tipsViewMode, storesViewMode, tipsSortBy, storesSortBy, language, tipWizardDisabled, navLayout, hasSeenPreferencesHint, owner | – | apiKey read; owner all; Admin all | `/api/user-settings` | read **owner or Admin only**; write owner or Admin | covered (changed) – D1 |
| StoreTag | `id` | name*, slug*, color, categoryId | belongsTo StoreTagCategory | apiKey read; authenticated create; Admin all | `/api/store-tags` | read public; create any signed-in user (store editor adds missing tags); update/delete Admin | covered |
| StoreTagCategory | `id` | name*, slug*, sortOrder | hasMany StoreTag (`categoryId`) | apiKey read; Admin all | `/api/store-tag-categories` | read public; write Admin | covered |
| TipTagCategory | `id` | name*, slug*, sortOrder | hasMany TipTag (`categoryId`) | apiKey read; Admin all | `/api/tip-tag-categories` | read public; write Admin | covered |
| TipTag | `id` | name*, slug*, color, categoryId | belongsTo TipTagCategory | apiKey read; authenticated create; Admin all | `/api/tip-tags` | read public; create any signed-in user (tip editor adds missing tags); update/delete Admin | covered |
| Store | `id` | name, url, description, tagIds[], screenshotKey, faviconUrl, priceRange, shippingTime, shipFrom[], paymentMethods[], customerServiceLanguages[], deletedAt (soft delete), owner | hasMany Comment (`storeId`), Vote (`storeId`); DynamoDB stream (INSERT → screenshot) | apiKey read; owner all; Mod read/create/update/delete; Admin all | `/api/stores` | read public; create any signed-in user (becomes owner); update/delete owner, Mod or Admin | covered |
| Tip | `id` | title, content, imageKeys[], tagIds[], skillLevel (int), timeRequired, budgetImpact, requiredMaterials[], safetyWarnings[], published, deletedAt (soft delete), owner | hasMany Comment (`tipId`), Vote (`tipId`) | apiKey read; owner all; Mod r/c/u/d; Admin all | `/api/tips` | same as Store | covered |
| NewsItem | `id` | title*, content, summary, published, owner | hasMany Comment (`newsItemId`) | apiKey read; Mod r/c/u/d; Admin all | `/api/news-items` | read public; write Mod or Admin (no owner rule) | covered |
| Comment | `id` | content, storeId, tipId, newsItemId, commentType, parentCommentId, deleted (soft delete), owner | belongsTo Store / Tip / NewsItem | apiKey read; owner all; Mod r/c/u/d; Admin all | `/api/comments` | same as Store | covered |
| Vote | `id` | value (int), storeId, tipId, owner | belongsTo Store / Tip | apiKey read; owner all; Admin all | `/api/votes` | read public; create signed-in; update/delete owner or Admin | covered |
| TipFavourite | `id` | tipId*, owner | – | owner all; Admin all (no public read) | `/api/tip-favourites` | signed-in only; list returns only the caller's rows unless Admin; get/delete owner or Admin | covered |
| StoreFavourite | `id` | storeId*, owner | – | owner all; Admin all (no public read) | `/api/store-favourites` | same as TipFavourite | covered |
| MaterialMapping | `id` | materialName*, tagId | – | apiKey read; Admin all | `/api/material-mappings` | read public; write Admin | covered |
| AuditLog | `id` | actorId*, actorName, entityType*, entityId*, entityLabel, action*, field, oldValue, newValue | GSIs `byEntityType`, `byActorId`, `byEntityId` | Admin all; Mod read | `/api/audit-logs` | read Mod or Admin (an `eq` filter on an indexed field uses the GSI); create/update/delete Admin; normal writes go through `log-audit-event` | covered |
| FeaturedCosplay | `id` | imageVersion, imageWidth, imageHeight, pendingUpload (json `{version*, key*, state, reason, startedAt*}`), altText*, instagramPostUrl, character, event, year, active* (default `false`), sortOrder*, cosplayer* (json credit `{userId, name, instagram}`), photographer (json credit) | – | apiKey read; Mod read/create/update/delete; Admin all; `disableOperations(['delete'])` | `/api/featured-cosplays` | read public; create/update Mod or Admin; `DELETE` refused with 405 (and absent from the OpenAPI document), removal is `removeFeaturedCosplay` in section 2; nested shapes checked by `FeaturedCosplayRules`, `active` default by `ModelDef.defaultValue` – proof: `FeaturedTest`, `ApiTest.featuredCosplayLifecycleAndCleanup` | covered |

`*` = required on create. The frontend never used the lazy relationship loaders (`store.comments()` etc.) – children
are always fetched with a filtered `list`, which the REST `filter` parameter supports (`eq`, `ne`, `contains`,
`beginsWith`, `gt/ge/lt/le`, `attributeExists`, `and`, `or`, `not`).

The `Tag` alias in `Schema` (`Tag` → `StoreTag`) is kept in the frontend client.

## 2. Custom queries and mutations

| Operation | Arguments | Returns | Amplify auth | REST route | Lambda | Status |
|---|---|---|---|---|---|---|
| checkAvailability (query) | username?, email? | `{usernameAvailable, emailAvailable}` | apiKey (public) | `GET /api/account/check-availability` | account | covered |
| listGroupMembers (query) | groupName* | `string[]` (subs) | apiKey (public) | `GET /api/account/list-group-members` | account | covered |
| setUserGroup (mutation) | userId*, groupName*, inGroup* | boolean | group Admin | `POST /api/account/set-user-group` | account | covered |
| findLinkCandidate (query) | – | `{found, maskedUsername, hasPassword, linkedProviders[]}` (main 88ba39e; was `{found, maskedUsername, autoLinked, nativeUsername, linkToken}`) | authenticated | `GET /api/account/find-link-candidate` | account | covered – never links silently, see below |
| linkFederatedAccount (mutation) | password* | `{success, reason, nativeUsername, linkToken}` | authenticated | `POST /api/account/link-federated-account` | account | covered |
| claimNativeUsername (mutation) | username* | `{success, reason, nativeUsername, linkToken}` | authenticated | `POST /api/account/claim-native-username` | account | covered |
| abandonFederatedSignup (mutation) | – | `{success}` | authenticated | `POST /api/account/abandon-federated-signup` | account | covered |
| beginConnectProvider (mutation) | – | `{success, nativeUsername, token}` | authenticated | `POST /api/account/begin-connect-provider` | account | covered |
| linkAdditionalProvider (mutation) | nativeUsername*, token* | `{success, reason, nativeUsername, linkToken}` | authenticated | `POST /api/account/link-additional-provider` | account | covered |
| setInitialPassword (mutation) | newPassword* | `{success, reason}` | authenticated | `POST /api/account/set-initial-password` | account | covered |
| notifyPasswordChanged (mutation) | context? | `{success}` | authenticated | `POST /api/account/notify-password-changed` | account | covered |
| fetchUrlMetadata (query) | url* | `{title, description, faviconUrl}` or null | authenticated | `GET /api/ops/url-metadata` | api | covered |
| logAuditEvent (mutation) | entityType*, entityId*, entityLabel?, action*, field?, oldValue?, newValue? | boolean | authenticated | `POST /api/ops/log-audit-event` | api | covered |
| importProviderAvatar (new) | – | `{key, reason}` | authenticated | `POST /api/account/import-provider-avatar` | account | added – replaces the browser-side download in the onboarding wizard; see below |
| removeFeaturedCosplay (mutation) | id* | boolean | group Admin or Moderator | `POST /api/ops/remove-featured-cosplay` | api (`FeaturedCleanup`) | covered |
| retakeStoreScreenshot (mutation) | storeId* | boolean | group Admin or Moderator | `POST /api/ops/retake-store-screenshot` | api → invokes screenshot | covered (changed) – D4 |

Account linking without silent links (main 88ba39e, synced 2026-11-20): `findLinkCandidate` used to link a native
account that never set a password to the federated caller on the spot, so anyone with a verified social email could take
such an account over. It now only reports the match (`found`, masked username, `hasPassword`, and the registry keys of the
providers already linked, read with `AdminGetUser` from the `identities` attribute) and never links or deletes anything.
The caller proves ownership with the password (`linkFederatedAccount`) or by signing in through an already linked
provider; the frontend then reconnects the original provider with `beginConnectProvider` + `linkAdditionalProvider`
(already covered). Proof: `AccountServicesTest.findLinkCandidate*`.

`removeFeaturedCosplay` (main 5b0a059) purges every S3 object of the entry (`featured/originals/{id}/`,
`featured/resized/{480,960,1600}/{id}/`), then invalidates the CDN paths, then deletes the row, so a failed run can be
retried. The id must be a plain token (`[A-Za-z0-9_-]{1,128}`) because it becomes a recursive delete prefix. Proof:
`FeaturedTest.cleanup*`.

Provider avatar (added, 2026-11-14): when a federated user keeps their Google picture in the onboarding wizard, the
server imports it instead of the browser. `claimNativeUsername` copies `picture` from the shadow user to the new native
user, so a retry after the claim still finds it. The import reads `picture` from the caller's own Cognito record (never
from the request), fetches only https URLs on Google's avatar hosts without following redirects, accepts JPEG/PNG/WebP/
GIF up to 5 MB (content type and file signature must agree), stores it under `profile-pics/<sub>/` and logs every
failure reason; the wizard then falls back to the default avatar. Facebook's nested-JSON `picture` is already parsed;
its hosts must be added to `ProviderAvatarImporter.ALLOWED_HOSTS` when Facebook is re-enabled. An image the user
uploads themself still goes straight to S3 from the browser.

Behaviour carried over line by line from the handlers: federated-username parsing (`Google_…` etc.), provider-name
casing map, `USERNAME_PATTERN`, masked username, 60 s single-use link token stored in `custom:linkToken` /
`custom:linkTokenExp`, shadow-user delete before `AdminLinkProviderForUser`, rollback of the claimed native user when
linking fails, `ADMIN_USER_PASSWORD_AUTH` password proof, audit values truncated to 500 chars, the 200 KB / 10 s limits
and user agent of the metadata fetcher.

## 3. Cognito

| Item | Amplify | Target | Status |
|---|---|---|---|
| User pool sign-in | username primary, `email` alias (`usernameAttributes=[]`, `aliasAttributes=['email']`) | `constructs/Auth` (`signInAliases: username + email`) | covered; existing pool is imported (O1, decided) |
| Attributes | `nickname` (mutable, optional), `custom:pronouns`, `custom:lastSeen`, `custom:passwordSetAt`, `custom:linkToken`, `custom:linkTokenExp` | same | covered |
| Groups | Admin, Moderator, User, Cosplayer, Photographer | `CfnUserPoolGroup` × 5 | covered |
| Google IdP | client id/secret from Amplify secrets; scopes openid, profile, email; maps `picture`, `email_verified` | `UserPoolIdentityProviderGoogle`; id/secret from Secrets Manager (CloudFormation dynamic reference) | covered; secret location – see §9 |
| Discord IdP (main 88ba39e) | custom OIDC provider `Discord`, issuer `https://discord.com`, scopes openid, identify, email; maps `email`, `email_verified`, `picture`; secrets `DISCORD_CLIENT_ID/SECRET` | `UserPoolIdentityProviderOidc` named `Discord`, added to the app client; secret `cosplayresources/<env>/discord-oauth` (keys `clientId`, `clientSecret`). **Off by default**: only with `-c discord=true`; the web app shows the button only when `config.json` lists `discord` in `socialProviders`. Username prefix and registry in `FederatedUsernames` + `frontend/src/config/authProviders.ts` | **decision** – O6; code done, synth-tested, never run against Cognito/Discord |
| OAuth | callback/logout: `http://localhost:5173/`, `https://cosplayresources.nl/`, `https://www.cosplayresources.nl/` | same list on the app client | covered |
| App client | access/id token 15 min, refresh 7 days; flows `ALLOW_USER_AUTH`-default set + `ALLOW_ADMIN_USER_PASSWORD_AUTH` + `ALLOW_CUSTOM_AUTH` | same | covered |
| Email | SES identity `no-reply@cosplayresources.nl` (eu-central-1), from `CosplayResources.nl <no-reply@…>` | `UserPoolEmail.withSES` | covered |
| Custom domain | `auth.cosplayresources.nl`, managed login v2, only on `main`, cert from `CUSTOM_DOMAINS_CERT_ARN` (us-east-1) | only when `env=prod` and `certArn` is set; `customDomains=false` for the first deploy while Amplify holds the name | covered |
| Identity pool | created by Amplify for S3 credentials (guest + authenticated roles) | **removed** – storage goes through presigned URLs | covered (changed) – D3 |
| Trigger: preSignUp | Turnstile check for `PreSignUp_SignUp` (test secret unless `TURNSTILE_USE_REAL_KEY=true`, real key from SSM `/turnstile/SECRET_KEY`); other sources pass | handler `preSignUp` | covered |
| Trigger: postConfirmation | on `PostConfirmation_ConfirmSignUp` add user to `User` group; errors swallowed | handler `postConfirmation` | covered |
| Trigger: postAuthentication | set `custom:lastSeen`; ensure `User` group; errors swallowed. Main 014a41b adds `AdminAddUserToGroup` to the role | handler `postAuthentication`; both actions were already granted here (D5) | covered |
| Trigger: defineAuthChallenge | single-shot CUSTOM_CHALLENGE flow | handler `defineAuthChallenge` | covered |
| Trigger: createAuthChallenge | public param `prompt=link-token`, metadata `LINK_TOKEN_CHALLENGE` | handler `createAuthChallenge` | covered |
| Trigger: verifyAuthChallengeResponse | compare answer with `custom:linkToken`, check expiry, clear token, then accept | handler `verifyAuthChallengeResponse` | covered |
| Trigger: customMessage | branded HTML for SignUp/ResendCode, ForgotPassword (link with code + email), AdminCreateUser; others default | handler `customMessage`, `EmailBuilder` | covered |

## 4. Storage

| Path | Amplify access | Target | Status |
|---|---|---|---|
| `screenshots/*` | guest + authenticated read; Admin read/write/delete | read via CDN; write by the screenshot Lambda; Admin may request upload URL / delete | covered |
| `profile-pics/{entity_id}/*` | guest read; authenticated read/write (own identity folder); Admin r/w/d; other groups r/w | read via CDN; `POST /api/storage/upload-url` allows `profile-pics/{sub}/…` for the caller, any folder for Admin; delete Admin | covered (changed) – D3 |
| `public/*` | guest read; authenticated read/write; Admin r/w/d | read via CDN; upload URL for any signed-in user; delete Admin | covered |
| `featured/originals/*` | Admin + Moderator read/write; never public | upload URL for Admin and Moderator only (`StorageRules`); the CDN answers 403 (edge function) and a bucket policy denies CloudFront; no delete through the API (the cleanup operation removes them). Staff cannot *read* originals any more: nothing in the UI does (previews use the local file) | covered (changed) – D10 |
| `featured/resized/*` | guest, authenticated and staff read; written only by the resize Lambda (CDK grant) | read via CDN (immutable, 1-year cache); no upload URL for anybody (`StorageRules`) | covered |
| Reads | CloudFront (`cdn.cosplayresources.nl`) in front of the bucket, OAC | `constructs/Assets` | covered |
| Uploads | `uploadData` (aws-amplify/storage, identity-pool credentials) | presigned `PUT` from `POST /api/storage/upload-url` (5 min, content-type bound) | covered |
| Deletes | `remove` (only Admin was actually allowed) | `DELETE /api/storage/object?path=` | covered |

## 5. Functions, IAM and environment

| Amplify function | IAM / env in `postInit` | Target Lambda (handler) | IAM in CDK | Status |
|---|---|---|---|---|
| (AppSync resolvers + DynamoDB data sources) | managed by Amplify | `api` (HTTP) | read/write on the 16 tables + AuditLog indexes; S3 put/delete on the bucket; `lambda:InvokeFunction` on screenshot | covered |
| check-availability | `AdminGetUser`, `ListUsers` on `*`; `USER_POOL_ID` | `account` (HTTP) | scoped to the pool ARN | covered |
| setUserGroup / listGroupMembers | `ListUsers`, `ListUsersInGroup`, `AdminAddUserToGroup`, `AdminRemoveUserFromGroup`, `AdminListGroupsForUser` on `*` | `account` | scoped to the pool ARN | covered |
| link-federated-account | 8 `cognito-idp:Admin*`/`ListUsers` actions on `*`; `USER_POOL_ID`, `USER_POOL_CLIENT_ID` | `account` | scoped to the pool ARN | covered |
| set-initial-password | `AdminGetUser`, `AdminSetUserPassword`, `AdminUpdateUserAttributes` | `account` | scoped to the pool ARN | covered |
| notify-password-changed | `AdminGetUser` on pool; `ses:SendEmail`/`SendRawEmail` on the identity; `APP_BASE_URL` | `account` | same | covered |
| log-audit-event | write on AuditLog; `AUDIT_TABLE` | `api` | part of table grants | covered |
| resize-featured-image (main 5b0a059) | Node 22 arm64, 2048 MB, 60 s; sharp layer; EventBridge rule on S3 "Object Created" `featured/originals/` (2 retries, 1 h); `s3:Get/Put/DeleteObject` + `ListBucket` on `featured/*` only; table read/write; `cloudfront:CreateInvalidation`; `BUCKET_NAME`, `FEATURED_TABLE`, `CDN_DISTRIBUTION_ID` | `FeaturedResize` (`constructs/FeaturedImages`): same runtime, memory, timeout, rule and grants; esbuild-bundled `backend/featured-resize`, sharp layer from `scripts/build-sharp-layer.mjs`; bucket sends events to EventBridge | **unverified** – D8; logic proven by 32 `node:test` tests (real sharp, fake AWS), template by `CosplayResourcesStackTest`, never run on Lambda |
| featured-cleanup | `featured/*` delete + list, table read/write, `cloudfront:CreateInvalidation`, `CDN_DISTRIBUTION_ID` | `api` (route `remove-featured-cosplay`): list on `featured/*`, delete (bucket wide, as for the admin delete route), invalidation, `CDN_DISTRIBUTION_ID` | covered |
| fetch-url-metadata | none (outbound HTTP) | `api` | – | covered |
| store-screenshot | Chromium layer; alias `live`; Store stream (INSERT, batch 1, LATEST); S3 put; Store table r/w; `BUCKET_NAME`, `STORE_TABLE`; 120 s, 1024 MB | `screenshot` | same grants, same stream filter, same layer zip | **unverified** – D4 |
| postAuthentication | `AdminUpdateUserAttributes` on `*` (and, in practice, `AdminAddUserToGroup` was missing) | `postAuthentication` | both actions, scoped to user pools in this account/region | covered (changed) – D5 |
| postConfirmation | `AdminAddUserToGroup` | `postConfirmation` | same scope | covered |
| preSignUp | `ssm:GetParameter` on `/turnstile/*`; `TURNSTILE_USE_REAL_KEY` | `preSignUp` | same | covered |
| verifyAuthChallengeResponse | `AdminGetUser`, `AdminUpdateUserAttributes` | `verifyAuthChallengeResponse` | same scope | covered |
| define/createAuthChallenge, customMessage | none; `APP_BASE_URL` for customMessage | same names | – | covered |
| All Lambdas | `SENTRY_ENABLED`, `SENTRY_ENVIRONMENT`, `SENTRY_RELEASE`, `SENTRY_DSN_BACKEND`; 1-week log retention | all | env from CDK context; log groups with 7-day retention | covered |

## 6. Scheduled jobs

| Job | Amplify | Target | Status |
|---|---|---|---|
| cleanupUnfinishedSignups | daily; lists users, deletes those older than 30 days without `custom:passwordSetAt`, then their Profile row; `ListUsers`, `AdminDeleteUser`, `dynamodb:DeleteItem` on Profile | handler `cleanupUnfinishedSignups`; EventBridge rule `rate(1 day)` | covered |

## 7. Seed data

| Item | Amplify | Target | Status |
|---|---|---|---|
| `custom-seed/data/{StoreTag,StoreTagCategory,TipTag,TipTagCategory}.json` | `AwsCustomResource` `transactWriteItems` on create/update | files moved (`git mv`) to `infra/seed/`; same custom-resource seeding in `constructs/TagSeed`; `skipSeed=true` when data is migrated | covered |
| `custom-seed/data/FeaturedCosplay.json` + `featured-placeholders/` (main 6e5f1f2) | demo rows (nested credits as DynamoDB maps) and pre-resized placeholder images, deployed only to `ampx sandbox` (`amplify-backend-type = sandbox`) | `infra/seed/FeaturedCosplay.json` + `infra/seed/featured-placeholders/` (`git mv`); `TagSeed` now writes nested maps/lists/nulls and skips demo models unless `Settings.demoContent()` (env `dev`); `FeaturedImages` copies the images to `featured/resized/` (`prune=false`, removed with the stack) – D11 | covered (changed) – D11 |

## 8. Hosting and CDN

| Item | Amplify | Target | Status |
|---|---|---|---|
| Asset CDN | CloudFront + OAC on the storage bucket, GET/HEAD, caching optimized, optional alias `cdn.cosplayresources.nl` with `CUSTOM_DOMAINS_CERT_ARN`, output `cdnDomain` | `constructs/Assets` | covered |
| Featured photo CDN rules (main 5b0a059) | `featured/originals/*`: CloudFront Function 403 (uncached) + bucket policy Deny for CloudFront; `featured/resized/*`: 1-year cache policy | same, in `constructs/Assets` (behaviours, function, cache policy, bucket policy) | covered; proof: `CosplayResourcesStackTest.featuredPhotosAre…` |
| Web hosting | Amplify Hosting (`amplify.yml`: `npm ci`, `npm run build`, `dist/`) | `constructs/WebHosting`: private S3 bucket + CloudFront (OAC, SPA fallback, optional apex/www aliases); the app is built by CDK bundling and deployed with `BucketDeployment` on every `cdk deploy` | covered; DNS/cert steps in `cutover.md` |
| Build-time env | `VITE_TURNSTILE_SITE_KEY` from SSM on main, `VITE_MAINTENANCE_MODE`, `VITE_SENTRY_RELEASE`, `VITE_SENTRY_BRANCH` | Turnstile site key (SSM in prod) and maintenance (`-c maintenance=true`) in the deployed `config.json`; Sentry release/branch passed to the CDK frontend build | covered |
| CI/CD | Amplify pipeline on push (`ampx pipeline-deploy`) | one `cdk deploy` builds and ships everything, run by hand; no pipeline yet | **decision** – O4 |

## 9. Secrets, Sentry and email

| Item | Amplify | Target | Status |
|---|---|---|---|
| Google client id / secret | Amplify secrets `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Secrets Manager secret `cosplayresources/<env>/google-oauth` (JSON keys `clientId`, `clientSecret`), referenced by CloudFormation dynamic reference – never read by code or by me | covered; you create the secret |
| Turnstile secret | SSM `/turnstile/SECRET_KEY` (SecureString) | unchanged | covered |
| Turnstile site key | SSM `/turnstile/SITE_KEY` | unchanged (read in the build shell) | covered |
| Backend Sentry | `@sentry/aws-serverless`, enabled only on `main`, PII scrubbing of password/token/… fields, user + lambda context | `io.sentry:sentry` wrapper `Telemetry` with the same gate, scrub list and tags | covered |
| Frontend Sentry | `@sentry/vue` | untouched | covered |
| Transactional email | SES `no-reply@cosplayresources.nl`; HTML from `shared/email-builder.ts` | `EmailBuilder` (same markup) + SES v2 | covered |
| ACM certificate | `CUSTOM_DOMAINS_CERT_ARN` env | CDK context `certArn` | covered |

## 10. Frontend

| Item | Before | After | Status |
|---|---|---|---|
| Data client | `generateClient<Schema>()` behind `useData()` | `frontend/src/api/client.ts` – REST client with the same `models` / `queries` / `mutations` surface, typed from `frontend/src/api/openapi.d.ts`, generated from the Quarkus records' OpenAPI document | covered |
| `Schema` type imports (≈50 files) | `@amplify/data/resource` | `@/api/schema` | covered |
| Storage | `uploadData`, `remove` from `aws-amplify/storage` | `src/api/storage.ts` (presigned PUT, API delete) | covered |
| Auth | `aws-amplify/auth` | unchanged library; configured from `src/config/backend.ts` (CDK outputs via `VITE_*`) | covered |
| Config | `amplify_outputs.json` | `config.json` written by the CDK deploy, loaded by `frontend/src/config/backend.ts` before startup (`VITE_*` only for local dev) | covered |
| e2e mock | aliases for `aws-amplify/{auth,data,storage,utils}` | `auth`/`utils` aliases kept; data + storage mocked at `@/api/client` and `@/api/storage` | covered |
| Featured cosplay frontend (main 019155d, 8d7cf5e, 1393ce0) | `src/modules/featured`, `src/components/home`, `client.models.FeaturedCosplay`, `client.mutations.removeFeaturedCosplay`, `uploadData`, `onCreate`/`onUpdate` subscriptions, `@amplify/*` imports | moved under `frontend/` (`git mv`); typed through `@/api/schema` (nested credit/pending types added there), REST client path `featured-cosplays` + `removeFeaturedCosplay`, uploads through `uploadFile`, key layout in `frontend/src/utils/featuredKeys.ts`; the admin pages refresh by polling instead of subscriptions – D9 | covered (changed) – D9; proof: type-check + build, Playwright specs not run |
| Social providers (main 88ba39e) | `@amplify/shared/auth-providers` registry, Discord button | `frontend/src/config/authProviders.ts`; buttons and linked-account rows follow `config.json` `socialProviders` (`VITE_SOCIAL_PROVIDERS` for local dev, both providers in the mock) | covered |
| Mock layer for featured + linking (main 1393ce0, 88ba39e) | `uploadData`/`getUrl`/`remove` mocks, `onCreate`/`onUpdate`, `linkCandidate` flag | `uploadFile` mock with progress, failure flag and upload log; FeaturedCosplay seed rows, load/remove failure flags, `simulateFeaturedProcessed/Failed`; `linkCandidate` flag; subscription mocks dropped | covered |
| Tag creation by any signed-in user (main PR #26, `StoreTag`/`TipTag` `allow.authenticated().to(['create'])`) | `useCreateTag` (`client.models.StoreTag/TipTag.create`), `useTagUsage` (`list({selectionSet: ['tagIds']})`), `TagPicker` | `ModelDef.authenticatedCreate()` on `STORE_TAG` and `TIP_TAG` (`AccessPolicy.canCreate`; update/delete stay Admin) – proof: `AuthorizationTest`, `CrudServiceTest`, `ApiTest`. Both composables are unchanged: they use the REST client through `useData()` (`selectionSet` is ignored, every field comes back) | covered |
| Store `paymentMethods[]`, `customerServiceLanguages[]` (main PR #26) | nullable string arrays on `Store` | added to `Store` and `StoreInput` records, so to the OpenAPI document and `openapi.d.ts`; DynamoDB needs no schema change; the migration script copies attributes as they are | covered |
| UI overhaul, Tailwind layers, stores/tips editors (main PR #26 and earlier) | `src/style.css`, `TagSelector`, `RemovableChip`, `FilterFacetMaxRating`, `ProfileInfoCard` at `users/components/` | followed main: new files under `frontend/` (`styles/`, `public/layers.css`, `@iconify/tailwind4` dev dependencies in `frontend/package.json`), deleted files removed, `ProfileInfoCard` at `users/components/profile/`; `@amplify/data/resource` type imports became `@/api/schema`; `noUnusedLocals`/`noUnusedParameters` on in `frontend/tsconfig.app.json` | covered – proof: type-check + build, Playwright specs not run |
| Hosted UI logout (main `useSignOut`) | `markHostedUiSession`, `redirectToHostedUiLogout` | main's version taken as is (Cognito auth only, replaces the earlier placeholder) | covered, unverified against real Cognito |

## Deliberate differences

- **D1 – UserSettings is no longer world-readable.** Amplify exposed it through the public API key. Every frontend
  read already used the signed-in mode, so nothing depends on public reads. One line in `Models.java` restores parity.
- **D2 – `owner` and key fields cannot be reassigned by non-admins**, and non-admins can only create a
  Profile/UserSettings row whose `userId` is their own `sub`. Amplify allowed both (a documented footgun).
- **D3 – No identity pool.** `profile-pics/{identityId}/…` becomes `profile-pics/{sub}/…` for new uploads. Existing
  keys keep working because reads go through the CDN and the stored `profilePic` path is not rewritten.
- **D4 – Screenshot function.** Rewritten from puppeteer to Java driving the same `@sparticuz/chromium` layer binary
  (`--headless --screenshot`). The "retake" call now invokes it asynchronously and returns `true` once the store is
  found, instead of waiting ~20 s inside the request (HTTP API hard limit is 30 s). Page-load waiting uses
  `--virtual-time-budget` rather than puppeteer's `networkidle2`. Not runnable locally – treat as unverified.
- **D5 – postAuthentication gets `AdminAddUserToGroup`.** The Amplify policy only granted
  `AdminUpdateUserAttributes`, so the "ensure User group" call was failing silently for federated users.
- **D6 – List pagination.** AppSync applied `limit` before the filter (pages could come back short or empty).
  The REST list returns up to `limit` *matching* rows; without `limit` it returns up to 1000 with a `nextToken`.
- **D7 – Cognito IAM scope.** `resources: ['*']` became the user pool ARN (account Lambda) or user pools of this
  account/region (triggers, to avoid a CloudFormation cycle).

- **D8 – The resize function stays Node.** WebP output needs libvips (sharp); there is no maintainable pure-Java encoder, so
  `backend/featured-resize` is the one function that is not Quarkus (TypeScript bundled by esbuild, sharp layer, arm64,
  Node 22). Sentry is not wired into it (errors go to CloudWatch; EventBridge retries twice). Open to change: O7.
- **D9 – No subscriptions.** The REST API cannot push. `FeaturedCosplay` `onCreate`/`onUpdate` is replaced by a fetch plus a
  refresh every 15 s on the admin pages (skipped while a write of the page is in flight); the existing 5 s polling while a
  photo is processing is unchanged.
- **D10 – Staff cannot read originals.** Amplify allowed Admin/Moderator to read `featured/originals/*` through their
  identity credentials. The REST API has no read route for them and nothing in the UI reads originals.
- **D11 – `dev` is the sandbox.** Amplify seeded the demo featured rows and images only for `ampx sandbox`; here only
  the `dev` environment gets them, never `prod` or any other env name.
- **D12 – A placeholder for an uncommitted main change.** Main's committed `useAuth.ts` calls `markHostedUiSession()`, whose
  implementation (Hosted UI session marker, used by sign-out) was only in uncommitted working-tree changes on main when
  this branch was synced. `useSignOut.ts` exports an empty function so the build works; replace it by main's version once
  it is committed (the next sync will conflict there on purpose).

## Decisions

- **O1 – Existing users: DECIDED (2026-11-14) – import the existing Amplify user pool.** The CDK pool definition
  matches the Amplify pool and is adopted with `cdk import` (`importUserPool=true` phase), which keeps users,
  passwords, `sub` values, group memberships and linked Google identities. No `sub` remap is needed. Steps: section 3
  of `cutover.md`. The new-pool alternative is kept there for reference only.

## Open decisions

- **O6 – Discord sign-in.** Main added Discord as a custom OIDC provider. Everything needed is implemented but switched off:
  `-c discord=true` adds the `Discord` identity provider (secret `cosplayresources/<env>/discord-oauth`) and lists `discord`
  in `config.json`. Decide whether to enable it, create the Discord application and secret, and whether the avatar
  importer should also accept Discord's CDN host (`cdn.discordapp.com`; today only Google hosts are allowed, as on main).
  The provider is a new resource next to the (imported) pool and changes the app client's identity providers in place, so
  switch it on with a deploy after the pool import.
- **O7 – Featured photo resizer runtime.** Default implemented: Node 22 + sharp (D8). Alternative: Java with a native WebP
  library in a layer, which would remove the only non-Quarkus function but needs a verified arm64/x86 build of it.

- **O2 – Public reads.** Default implemented: unauthenticated `GET` on the models that had API-key read (the key was
  shipped in the browser bundle, so this is equivalent). Alternative: put WAF/rate limiting or a CloudFront in front.
- **O3 – Table design.** Default implemented: same shape as Amplify (one table per model, scans with filters, GSIs
  only on AuditLog). Adding GSIs (comments by target, votes by target, favourites by owner, profile by username) is a
  cheap follow-up once you want it; it does not change the REST contract.
- **O4 – CI/CD.** Amplify's push-to-deploy pipeline is gone; nothing replaces it yet. Say if you want a GitHub
  Actions workflow or CDK Pipelines.
- **O5 – Cutover order.** `cutover.md` proposes: deploy new stack beside Amplify → migrate data (dry run, then
  real) → point DNS → retire Amplify. Confirm you are fine with a short read-only window during the data copy.
