# Deployment Guide: Cosplay Resources (Amplify Gen 2)

This project uses AWS Amplify Gen 2, which provides a code-first experience for building full-stack applications.

## Prerequisites

- An AWS Account.
- Node.js (v18.x or later).
- AWS CLI configured with appropriate permissions (for local sandbox).

## Local Development (Sandbox)

To start a local development environment with a cloud-backed sandbox:

1. Install dependencies:
   ```bash
   npm install
   ```

2. Start the Amplify sandbox:
   ```bash
   npx ampx sandbox
   ```
   *This will deploy your backend resources (Auth, Data, Storage) to a temporary sandbox environment.*

3. In a separate terminal, start the Vite dev server:
   ```bash
   npm run dev
   ```

## Production Deployment

### 1. Connect to AWS Amplify Console

1. Push your code to a Git provider (GitHub, GitLab, Bitbucket).
2. Go to the [AWS Amplify Console](https://console.aws.amazon.com/amplify/home).
3. Click **"Create new app"** and select your Git provider.
4. Choose the repository and the branch (e.g., `main`).

### 2. Configure Build Settings

Amplify Gen 2 automatically detects the build settings for Vue and Vite. Ensure the following:

- **Build command**: `npm run build`
- **Output directory**: `dist`

### 3. Set Secrets (Social Auth)

Social login (Google; Facebook is scaffolded but currently disabled/commented out)
reads its Client IDs and Secrets via Amplify's own `secret()` mechanism (see
`amplify/modules/users/auth/resource.ts`). These are managed per-branch in the Amplify Console and
per-sandbox locally — **not** shared automatically between them.

**Production (`main` branch):**

1. In the Amplify Console, navigate to **App Settings** > **Secrets**.
2. Add the following secrets:
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
   - (`FACEBOOK_CLIENT_ID` / `FACEBOOK_CLIENT_SECRET` once Facebook is re-enabled)

**Local sandbox:**

```bash
npx ampx sandbox secret set GOOGLE_CLIENT_ID
npx ampx sandbox secret set GOOGLE_CLIENT_SECRET
```

(Each prompts for/reads the value; social login isn't required for local testing —
username/password sign-in works without these secrets being set.)

> Note: CDK's `SecretValue.ssmSecure()` (a shared-SSM-parameter approach) was evaluated
> as an alternative to avoid per-branch/sandbox duplication, but CloudFormation does not
> support SSM secure dynamic references on `AWS::Cognito::UserPoolIdentityProvider`
> properties — confirmed via a real deploy failure. Amplify's own `secret()` is the only
> working option for these fields.

### 3b. Set environment variables (Frontend Sentry)

Frontend Sentry is enabled fail-open and only ingests on `main` production builds/runtime.

Required runtime/build env vars:

- `VITE_SENTRY_DSN` — frontend Sentry DSN. Also read by the backend build (`bug-report-relay` Lambda), so set it for the whole app.
- `VITE_SENTRY_RELEASE` — git SHA only (release tag).
- `VITE_SENTRY_BRANCH` — must be `main` for ingest/upload.

Required build-time vars for source map upload:

- `SENTRY_AUTH_TOKEN`
- `SENTRY_ORG`
- `SENTRY_FRONTEND_PROJECT`

Notes:

- Replay: 1% baseline sessions, 100% on-error sessions.
- Tracing: 1%.
- Scrubbing blocklist includes: `password`, `token`, `authorization`, `cookie`, `code`, `secret`,
  `refreshToken`, `idToken`, `accessToken`.

### 4. Cognito Hosted UI Domain (main branch only)

`main` uses a custom Cognito Hosted UI domain: `auth.cosplayresources.nl`.
Non-main branches keep using their regular Amplify/Cognito-generated domains.

In `amplify/modules/users/auth/resource.ts`, include the production domain in both callbacks:

```typescript
logoutUrls: [
  'http://localhost:5173/',
  'https://cosplayresources.nl/',
],
callbackUrls: [
  'http://localhost:5173/',
  'https://cosplayresources.nl/',
],
```

Requirements for custom domain on `main`:

1. Request/import ACM certificate in **us-east-1** for `auth.cosplayresources.nl` (or wildcard covering it).
2. Set `CUSTOM_DOMAINS_CERT_ARN` to that certificate ARN for deployments.
   - The same env var is used by Cognito (`auth.cosplayresources.nl`), the API (`api.cosplayresources.nl`) and CDN (`cdn.cosplayresources.nl`).
3. Configure Cognito custom domain for `main` using that certificate.
4. Add DNS `CNAME` in Cloudflare:
   - Name: `auth`
   - Target: Cognito-provided CloudFront domain
   - Proxy status: **DNS only** (`proxied=false`)
   - Fetch target with AWS CLI:
     ```bash
     aws cognito-idp describe-user-pool-domain \
       --region "<your_user_pool_region>" \
       --domain auth.cosplayresources.nl \
       --query "DomainDescription.CloudFrontDistribution" \
       --output text
     ```
5. Update Google Cloud Console OAuth client:
   - Authorized JavaScript origins: `https://cosplayresources.nl`
   - Authorized redirect URI: `https://auth.cosplayresources.nl/oauth2/idpresponse`

### 4a. API domain (main branch only)

`main` serves the data API (AppSync) on `api.cosplayresources.nl`; other branches keep the default AppSync endpoint.
Code: `amplify/modules/generic/hosting/api-domain.ts`. The frontend reads it from `custom.apiDomain` in `amplify_outputs.json`.

1. **Before the first deploy**: the certificate behind `CUSTOM_DOMAINS_CERT_ARN` must cover `api.cosplayresources.nl`, or the deploy fails.
   - Names on an issued ACM certificate cannot be changed: request a new one in **us-east-1** for `cosplayresources.nl` + `*.cosplayresources.nl` (DNS validation, record in Cloudflare as DNS only).
   - Set `CUSTOM_DOMAINS_CERT_ARN` to the new ARN. Cognito and the CDN move to it in the same deploy; keep the old certificate until that deploy is done.
   - Get it right the first time: another ARN later replaces the AppSync domain (see the comment in `api-domain.ts`).
2. **During the first deploy**, once the backend phase is done, add the DNS `CNAME` in Cloudflare. Until it exists the new frontend cannot load data.
   - Name: `api`, proxy status: **DNS only**
   - Target:
     ```bash
     aws appsync get-domain-name \
       --region "<your_api_region>" \
       --domain-name api.cosplayresources.nl \
       --query "domainNameConfig.appsyncDomainName" \
       --output text
     ```
3. Check: `https://api.cosplayresources.nl/graphql` for queries, `wss://api.cosplayresources.nl/graphql/realtime` for live updates (notifications).

### 4b. Backend Sentry (main branch only ingest)

All Amplify Lambda handlers are wrapped with shared backend Sentry instrumentation (`amplify/modules/generic/shared/sentry.ts`).

Set these Amplify environment variables:

- `SENTRY_DSN_BACKEND` (required on `main` to ingest backend events)

Lambda env vars are wired automatically in `amplify/backend.ts`:

- `SENTRY_ENABLED` = `true` only on `main`, `false` otherwise
- `SENTRY_ENVIRONMENT` = `production` on `main`, otherwise branch name/sandbox
- `SENTRY_RELEASE` = `AWS_COMMIT_ID` (git SHA only)
- `NODE_OPTIONS=--enable-source-maps` (backend stack traces resolve via source maps)

If DSN is missing/invalid, handlers continue running (fail-open), but telemetry is skipped.

### 4c. Backend source map upload requirements

Sentry stack traces map correctly only if backend source maps are uploaded for the exact release (`SENTRY_RELEASE` = commit SHA).

Required CI/CD secrets for upload job:

- `SENTRY_AUTH_TOKEN`
- `SENTRY_ORG`
- `SENTRY_BACKEND_PROJECT`

Upload source maps during deploy for every `main` release, and ensure the uploaded release name exactly matches `AWS_COMMIT_ID`.

### 5. Cloudflare DNS automation script (reusable)

Use `scripts/cloudflare-upsert-cname.mjs` to create/update the required CNAME with proxy disabled.

Usage (args):

```bash
node scripts/cloudflare-upsert-cname.mjs \
  --zone-id "<cloudflare_zone_id>" \
  --record-name "auth.cosplayresources.nl" \
  --target "<cognito_cloudfront_target>" \
  --token "<cloudflare_api_token>"
```

Usage (env vars):

```bash
CF_ZONE_ID="<cloudflare_zone_id>" \
CF_RECORD_NAME="auth.cosplayresources.nl" \
CF_CNAME_TARGET="<cognito_cloudfront_target>" \
CF_API_TOKEN="<cloudflare_api_token>" \
node scripts/cloudflare-upsert-cname.mjs
```

The script always writes `proxied=false` and upserts an existing CNAME if found.

### 6. Custom Domain & CDN

The project includes a custom CDK stack for CloudFront (`amplify/modules/generic/hosting/cdn.ts`). 
To fully activate `cdn.cosplayresources.nl`:

1. Ensure the domain `cosplayresources.nl` is managed in Route 53.
2. Set `CUSTOM_DOMAINS_CERT_ARN` with an ACM certificate ARN that covers `cdn.cosplayresources.nl`.
3. The CloudFront distribution will be created automatically during deployment.

### 7. Post-Authentication Lambda

The system automatically tracks the `lastLogin` timestamp using a Post-Authentication Lambda trigger. No manual configuration is required as it is defined in `amplify/modules/users/auth/resource.ts`.

### 8. Account Linking (Social Login → Existing Native Account)

When someone signs in with Google/Microsoft using the same (verified) email as an
existing native (username/password) account, sign-up alone no longer auto-links the
two — the user is prompted, right after their first federated login, to enter that
account's password to confirm the link (see `LinkAccountPrompt.vue` and
`amplify/modules/users/functions/link-federated-account`). This requires:

- `ALLOW_ADMIN_USER_PASSWORD_AUTH` on the user pool client (added via CDK escape hatch
  in `amplify/modules/users/auth/resource.ts`'s `postInit`), so the backend can verify the entered
  password with `AdminInitiateAuth` before calling `AdminLinkProviderForUser`.
- The `link-federated-account` Lambda's IAM role additionally has
  `cognito-idp:AdminInitiateAuth`, `cognito-idp:AdminLinkProviderForUser`, and
  `cognito-idp:AdminDeleteUser` (the last one to remove the temporary federated user if
  the prompt is cancelled or the password is entered incorrectly 3 times).

No additional deployment steps are needed beyond a normal `ampx sandbox`/branch deploy —
these permissions are provisioned automatically.

## Data migrations

`amplify.yml` runs the pending data migrations right after the backend deploy
(`amplify/modules/generic/migrations/README.md`). While there are none, it does nothing and needs no permissions.

**Once, before the first migration is deployed**, give the Amplify app's service role (App settings > IAM roles) access:

1. Deploy once, so the ledger table and the SSM parameter exist.
2. Look up the table names:
   ```bash
   aws ssm get-parameter --name /cosplayresources/migrations/<app-id>/main --query Parameter.Value --output text
   ```
3. Add an inline policy, with the ledger table's name and the API id from the model tables (`<Model>-<api-id>-NONE`):
   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": "ssm:GetParameter",
         "Resource": "arn:aws:ssm:<region>:<account>:parameter/cosplayresources/migrations/*"
       },
       {
         "Effect": "Allow",
         "Action": ["dynamodb:DescribeTable", "dynamodb:Scan", "dynamodb:Query", "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem"],
         "Resource": [
           "arn:aws:dynamodb:<region>:<account>:table/<ledger-table>",
           "arn:aws:dynamodb:<region>:<account>:table/*-<api-id>-NONE",
           "arn:aws:dynamodb:<region>:<account>:table/*-<api-id>-NONE/index/*"
         ]
       }
     ]
   }
   ```

Every other branch with its own backend needs its own table names in that policy.

## Manual Steps Checklist

Still manual today (not fully automated in repository deploy flow):

1. Provision/validate ACM certificate for Cognito custom domain in **us-east-1**.
2. Set/verify `CUSTOM_DOMAINS_CERT_ARN` for deployment environments.
3. Attach certificate + custom domain (`auth.cosplayresources.nl`) to Cognito for `main`.
4. Run Cloudflare DNS upsert script with production values/API token.
5. Add the Cloudflare CNAME for `api.cosplayresources.nl` during the first `main` deploy (4a).
6. Update Google Cloud Console OAuth client origins/redirect URI when domain/auth settings change.
7. Add/rotate Amplify secrets in Amplify Console (per branch), including `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
8. Give the Amplify service role access to the tables before the first data migration (see "Data migrations").

## Administrative Access

To access the Admin Panel:

1. Go to the Cognito User Pool created by Amplify.
2. Create a group named `Admin`.
3. Add your user to the `Admin` group.
4. Sign out and sign back in to the application to refresh your session tokens.
