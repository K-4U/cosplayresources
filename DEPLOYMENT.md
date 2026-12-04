# Deployment Guide: Cosplay Resources

| Folder | What |
|---|---|
| `backend/` | Quarkus application on AWS Lambda (REST API + event functions) |
| `frontend/` | Vue app, served from S3 + CloudFront |
| `infra/` | AWS CDK (Java): all infrastructure, and the deploy of backend + frontend |

One `cdk deploy` builds the backend (Maven), builds the frontend (npm), and deploys both together with the
infrastructure. Moving off Amplify for the first time? Follow [docs/migration/cutover.md](docs/migration/cutover.md).

## Prerequisites

- JDK 21+, Node 22, AWS CLI v2 with credentials, `just` (optional). Without a local JDK or `frontend/node_modules`,
  CDK builds in Docker instead (`sam/build-java21`, `node:22`).
- `npm install` at the root (CDK CLI) and in `frontend/`.
- CDK bootstrapped once per account/region (`npx cdk bootstrap aws://<account>/eu-central-1` from `infra/`).

## Build and check (local, nothing is deployed)

```bash
just check
```

That is `./mvnw verify` at the root (backend tests, which also write `backend/api/target/openapi/openapi.json`, and
the CDK template tests) plus the frontend type-check. After changing a model record or endpoint, regenerate the
frontend types:

```bash
just api-types
```

## Environments

One CloudFormation stack per environment: `CosplayResources-<env>`. CDK context switches:

| Context | Meaning |
|---|---|
| `env` | `dev` (default), `prod`, or any short name. Non-prod stacks delete their data with the stack. |
| `certArn` | us-east-1 certificate for `cdn.` / `auth.cosplayresources.nl` (required for prod) |
| `siteCertArn` | us-east-1 certificate for the apex + `www` (optional) |
| `sentryDsn`, `release` | backend Sentry (only enabled for prod); `release` also tags the frontend build |
| `maintenance=true` | web app shows the maintenance page (via `config.json`, no rebuild) |
| `customDomains=false` | prod without custom domain names |
| `prebuilt=true` | deploy existing `backend/*/target/function.zip` and `frontend/dist` instead of building |
| `skipSeed=true` | don't write the tag seed data |
| `skipChromiumLayer=true` | synth without the Chromium layer (screenshots won't work) |

## Deploying

```bash
cd infra && npx cdk diff -c env=prod -c certArn=<CERT_ARN> -c siteCertArn=<SITE_CERT_ARN>
```

```bash
cd infra && npx cdk deploy -c env=prod -c certArn=<CERT_ARN> -c siteCertArn=<SITE_CERT_ARN>
```

Always read the diff first. A `replace` on the user pool, a table or the asset bucket means data loss.

The deploy uploads the frontend build, writes `config.json` (user pool, API URL, CDN host, Turnstile site key from
SSM, maintenance flag) and invalidates CloudFront. Frontend Sentry needs `VITE_SENTRY_DSN` (and
`SENTRY_AUTH_TOKEN`/`SENTRY_ORG`/`SENTRY_FRONTEND_PROJECT` for source maps) in your shell or `frontend/.env.production.local`.

## Secrets

| Secret | Where |
|---|---|
| Google OAuth client id/secret | Secrets Manager `cosplayresources/<env>/google-oauth`, JSON keys `clientId`, `clientSecret` |
| Turnstile secret / site key | SSM `/turnstile/SECRET_KEY` (SecureString), `/turnstile/SITE_KEY` |
| SES sender | verified identity `no-reply@cosplayresources.nl` in eu-central-1 |
