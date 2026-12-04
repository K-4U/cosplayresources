# Cutover: Amplify Gen 2 → Quarkus + CDK

Every command here changes AWS or DNS and is meant to be run **by you**, in order. Nothing in this repository has
been deployed or run against AWS; see [What has not been verified](#what-has-not-been-verified) before you start.

Placeholders: `<ACCOUNT>` AWS account id, `<APPSYNC_ID>` id inside the Amplify table names
(`Store-<APPSYNC_ID>-NONE`), `<OLD_POOL_ID>` the Amplify user pool, `<OLD_BUCKET>` the Amplify storage bucket,
`<CERT_ARN>` the existing us-east-1 certificate for `cdn.` and `auth.` (`CUSTOM_DOMAINS_CERT_ARN` today),
`<SITE_CERT_ARN>` a us-east-1 certificate for `cosplayresources.nl` + `www.cosplayresources.nl`.

Run commands from the repository root unless a step says otherwise. Use Git Bash or another POSIX shell.

## 0. Prerequisites (once)

- JDK 21+, Node 22, Python 3.13-compatible `python3` with pip (the search function's package is built with it, no
  Docker needed), AWS CLI v2 with credentials for `<ACCOUNT>`, `just` (optional).
- CDK bootstrap in eu-central-1:

```bash
cd infra && npx cdk bootstrap aws://<ACCOUNT>/eu-central-1
```

- Google OAuth secret in Secrets Manager. Put `{"clientId":"…","clientSecret":"…"}` in a local file, create the secret, then delete the file:

```bash
aws secretsmanager create-secret --region eu-central-1 --name cosplayresources/prod/google-oauth --secret-string file://google-oauth.json
```

- `us-east-1` certificate covering `cosplayresources.nl` and `www.cosplayresources.nl` (`<SITE_CERT_ARN>`), DNS-validated in Cloudflare. The existing `<CERT_ARN>` keeps serving `cdn.` and `auth.`.
- In the Google Cloud console, keep `https://auth.cosplayresources.nl/oauth2/idpresponse` as an authorized redirect URI.
- Discord sign-in is off by default (open decision O6 in the parity checklist). To switch it on later: register a Discord
  application with redirect URI `https://auth.cosplayresources.nl/oauth2/idpresponse`, store
  `{"clientId":"…","clientSecret":"…"}` as secret `cosplayresources/prod/discord-oauth` and add `-c discord=true`
  to the deploy commands below.

## 1. Install

```bash
npm ci
```

```bash
cd frontend && npm ci
```

The root `npm ci` installs the CDK CLI, esbuild and the migration script dependency, downloads the Chromium layer into
`infra/layers/` (`npm run download-chromium` if that was skipped) and builds the sharp layer for the featured-photo
resizer into `infra/layers/sharp/` (`npm run build-sharp-layer`; needs npm 10+ and network). Every `cdk deploy` below
builds the backend, the resize function (esbuild), the search function (`scripts/build-search-package.mjs`: pip downloads
the Linux arm64 wheels, so it needs network access to PyPI) and the frontend itself (Maven and npm, or Docker when they are
missing) and uploads them.

## 2. Try it in a throwaway environment first (recommended)

A `dev` stack is fully independent: new pool, empty tables, no custom domains, everything deleted with the stack.

```bash
cd infra && npx cdk deploy -c env=dev
```

Open the `SiteDomain` output in a browser (the app is already deployed there, configured through `config.json`) or
run it locally with the outputs in `frontend/.env.local` (`VITE_USER_POOL_ID`, `VITE_USER_POOL_CLIENT_ID`,
`VITE_COGNITO_DOMAIN`, `VITE_API_URL`, `VITE_CDN_DOMAIN`). Exercise sign-up, Google sign-in + account linking, store
creation (screenshot), uploads and the admin pages. Google sign-in redirects only work on the registered callback URLs
(localhost:5173 and cosplayresources.nl). A dev stack needs a
`cosplayresources/dev/google-oauth` secret too, or pass `-c googleSecretName=cosplayresources/prod/google-oauth`.
Remove it afterwards:

```bash
cd infra && npx cdk destroy -c env=dev
```

## 3. Production cutover (decided: keep the existing user pool)

Keeping the pool keeps every user's password, `sub`, group membership and linked Google identity, so no data needs
remapping. The other path is under [Alternative: new user pool](#alternative-new-user-pool).

### 3.1 Make Amplify keep its stateful resources (old `main` branch, in your main checkout)

Add this to `amplify/backend.ts` on `main`, commit and push so the Amplify pipeline deploys it:

```ts
import {RemovalPolicy} from 'aws-cdk-lib';

backend.auth.resources.userPool.applyRemovalPolicy(RemovalPolicy.RETAIN);
for (const group of Object.values(backend.auth.resources.groups)) {
    group.cfnUserGroup.applyRemovalPolicy(RemovalPolicy.RETAIN);
}
backend.storage.resources.bucket.applyRemovalPolicy(RemovalPolicy.RETAIN);
for (const table of Object.values(backend.data.resources.cfnResources.amplifyDynamoDbTables)) {
    table.applyRemovalPolicy(RemovalPolicy.RETAIN);
}
```

After the deploy, confirm in the CloudFormation console that the user pool, the five groups, the bucket and the 15
tables (16 once the featured-cosplay feature is deployed on `main`) show `DeletionPolicy: Retain`. The `groups` / `cfnUserGroup` property names are from memory; if
`check-amplify` complains, look them up in the Amplify docs before going on.

### 3.2 Record the old resource names

```bash
aws dynamodb list-tables --region eu-central-1 --query "TableNames[?ends_with(@, '-NONE')]"
```

```bash
aws cognito-idp list-user-pools --region eu-central-1 --max-results 20
```

```bash
aws s3 ls | grep -i cosplayresourcesdrive
```

Note `<APPSYNC_ID>`, `<OLD_POOL_ID>` and `<OLD_BUCKET>`.

### 3.3 Maintenance window

Set `MAINTENANCE_MODE=true` in the Amplify console for `main` and redeploy the frontend. From here until 3.10 the
site only shows the maintenance page, so no writes reach the old tables.

### 3.4 Delete the Amplify backend stack (hosting stays up)

In the CloudFormation console, find the root stack `amplify-<appId>-main-branch-…` and delete it (or use
`aws cloudformation delete-stack --stack-name <that name>`). Retained: pool, groups, tables, bucket. Deleted:
Lambdas, AppSync, identity pool, app client, Google IdP, `auth.` domain, asset CDN distribution.

### 3.5 Import the user pool into the new stack

Copy `docs/migration/import-mapping.example.json` to `infra/import-mapping.json` and replace every
`eu-central-1_REPLACE` with `<OLD_POOL_ID>`. Then:

```bash
cd infra && npx cdk import -c env=prod -c importUserPool=true --version-reporting=false --resource-mapping import-mapping.json
```

This creates the stack `CosplayResources-prod` containing only the pool and groups.

### 3.6 Deploy everything else (without the custom domains, which Amplify may still hold)

First look at the diff. **Stop if the user pool line says replace.** A replacement would delete every user. Fix the
property that differs in `constructs/Auth.java` (`createUserPool`) instead.

```bash
cd infra && npx cdk diff -c env=prod -c customDomains=false -c skipSeed=true -c maintenance=true -c sentryDsn=<BACKEND_DSN> -c release=$(git rev-parse HEAD)
```

```bash
cd infra && npx cdk deploy -c env=prod -c customDomains=false -c skipSeed=true -c maintenance=true -c sentryDsn=<BACKEND_DSN> -c release=$(git rev-parse HEAD)
```

`skipSeed=true` because the tag tables are filled by the data migration below. `maintenance=true` publishes the
frontend showing the maintenance page until 3.11.

### 3.7 Copy the data

Dry run first. It reads only and prints counts plus one before/after example per table:

```bash
node scripts/migrate-data.mjs --source-api-id <APPSYNC_ID> --target-env prod
```

```bash
node scripts/migrate-data.mjs --source-api-id <APPSYNC_ID> --target-env prod --execute
```

### 3.8 Copy the uploaded files

```bash
aws s3 sync s3://<OLD_BUCKET> s3://<AssetBucketName output> --region eu-central-1
```

Always copy the data (3.7) BEFORE the files: every copied `featured/originals/…` object triggers the resize function,
which deletes an original whose entry does not exist yet. With the rows in place it only tidies up older versions.

### 3.9 Frontend

Nothing to do: the deploy in 3.6 already built the frontend, uploaded it and wrote `config.json` (user pool, API URL,
CDN host, the Turnstile site key from SSM). Frontend Sentry needs `VITE_SENTRY_DSN` (and the source-map upload
variables) in your shell or `frontend/.env.production.local` when you run the deploy.

### 3.10 Move the domains

1. In the Amplify console, remove the custom domain `cosplayresources.nl` from the app (domain management).
2. Deploy with the domains:

```bash
cd infra && npx cdk deploy -c env=prod -c skipSeed=true -c maintenance=true -c certArn=<CERT_ARN> -c siteCertArn=<SITE_CERT_ARN> -c sentryDsn=<BACKEND_DSN> -c release=$(git rev-parse HEAD)
```

3. In Cloudflare, set DNS-only (grey cloud) CNAMEs:
   - `cdn` to the `CdnDomain` output.
   - `auth` to the `AuthDomainTarget` output.
   - `@` and `www` to the `SiteDomain` output.

### 3.11 Open the site and smoke-test

Deploy once more without the maintenance flag (only `config.json` changes):

```bash
cd infra && npx cdk deploy -c env=prod -c skipSeed=true -c certArn=<CERT_ARN> -c siteCertArn=<SITE_CERT_ARN> -c sentryDsn=<BACKEND_DSN> -c release=$(git rev-parse HEAD)
```

Check these flows:

- sign in with a password
- sign in with Google
- sign up with the captcha
- forgot-password email
- create a store (its screenshot appears within a minute or two)
- upload a tip image and a profile picture
- admin pages and the audit log

### 3.12 Clean up (only once you are satisfied)

- Delete the Amplify app in the Amplify console.
- Delete the retained old tables (`*-<APPSYNC_ID>-NONE`) and `<OLD_BUCKET>` by hand.
- Remove `MAINTENANCE_MODE` from the Amplify console.

### Rollback

Until 3.4 nothing is lost: turn maintenance mode off again. After 3.4 the old tables and bucket still exist (retained)
but the old API is gone. Rolling back means redeploying the `main` branch in Amplify; that creates a **new** pool
because the old one now belongs to `CosplayResources-prod`, so treat 3.4 as the point of no return.

## Alternative: new user pool

Not the chosen path (decision O1 is to import the existing pool); kept for reference only. A brand-new pool gives every user a new `sub`, and
passwords cannot be exported.

1. Deploy prod normally (3.6 without the import step, `customDomains=false`).
2. Create the users in the new pool: either a CSV user import job, after which users must reset their password, or
   a user-migration Lambda trigger, which keeps passwords but needs `USER_PASSWORD_AUTH` and a new trigger handler.
   Neither exists in this repo yet.
3. Build `sub-map.json` (`{"<old sub>": "<new sub>"}`) by matching users on username, then run the migration with
   `--sub-map sub-map.json`. It rewrites `owner`, `Profile.userId`, `ModuleSettings.userId` and `AuditLog.actorId`.
4. Re-add Admin/Moderator memberships. Google-linked users sign in with Google once and confirm the link.

## What has not been verified

Nothing here has touched AWS. Local checks passed:

- `mvn verify`: 59 tests.
- `cdk synth` for dev, prod, prod without domains, and the import phase.
- `npm run build` in `frontend/`, plus a mock-mode build.
- `cdk synth` with bundling: Maven built both Lambda zips and npm built the frontend inside CDK.

Not verified:

- Any deploy, `cdk import`, or whether the imported pool's properties match closely enough. The 3.6 diff is the check.
- SnapStart cold-start times and the 5-second Cognito trigger limit.
- The screenshot function driving the `@sparticuz/chromium` layer from Java. Its paths and flags are untested; screenshots may fail until adjusted.
- Presigned uploads from the browser (bucket CORS and the signed `Content-Type`).
- The Playwright mock suite. It starts a Vite dev server, which this rewrite did not run; the mock-mode build succeeded.
- The data migration script against real tables (only its argument handling was run). It no longer copies
  `UserSettings` (main replaced it by `ModuleSettings`, open decision O9 in the parity checklist) and copies the two
  composite-key tables `ModuleSettings` and `Draft` as they are.
- The search function on a real Lambda: whether the bundled tantivy wheel imports on the Python 3.13 arm64 runtime,
  the two search routes (`GET /api/search`, `GET /api/search/member`) behind API Gateway, and the rate limiter's
  DynamoDB counter table.
- The HTTP API access log (needs the CloudWatch Logs resource policy API Gateway creates on deploy).
- The soft-delete transaction (`TransactWriteItems`) against real DynamoDB; it is only tested against the in-memory store.
