# Deployment Guide: Cosplay Resources

The backend is a Quarkus application on AWS Lambda (`backend/`), with all infrastructure defined in AWS CDK (Java) in
`infra/`. The Vue frontend is a static build served from S3 + CloudFront, also created by `infra/`.

Moving off Amplify for the first time? Follow [docs/migration/cutover.md](docs/migration/cutover.md).

## Prerequisites

- JDK 21+, Node 22, AWS CLI v2 with credentials, `just` (optional)
- CDK bootstrapped once per account/region (`npx cdk bootstrap aws://<account>/eu-central-1` from `infra/`)

## Build and check (local, nothing is deployed)

```bash
just check
```

This runs the backend tests (`backend/mvnw verify`, which also builds both Lambda zips and
`backend/api/target/openapi/openapi.json`), the frontend type-check and `cdk synth`.

After changing backend models or endpoints, regenerate the frontend types:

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
| `sentryDsn`, `release` | backend Sentry (only enabled for prod) |
| `customDomains=false` | prod without custom domain names |
| `skipSeed=true` | don't write the tag seed data |
| `skipChromiumLayer=true` | synth without the Chromium layer (screenshots won't work) |

## Deploying a backend change

```bash
cd backend && ./mvnw -B verify
```

```bash
cd infra && npx cdk diff -c env=prod -c certArn=<CERT_ARN> -c siteCertArn=<SITE_CERT_ARN>
```

```bash
cd infra && npx cdk deploy -c env=prod -c certArn=<CERT_ARN> -c siteCertArn=<SITE_CERT_ARN>
```

Always read the diff first. A `replace` on the user pool, a table or the asset bucket means data loss.

## Deploying the frontend

Put the stack outputs in `.env.production.local` (see `.env.example`), then build and upload:

```bash
VITE_TURNSTILE_SITE_KEY=$(aws ssm get-parameter --name /turnstile/SITE_KEY --query Parameter.Value --output text) npm run build
```

```bash
aws s3 sync dist s3://<SiteBucketName> --delete
```

```bash
aws cloudfront create-invalidation --distribution-id <SiteDistributionId> --paths "/*"
```

## Secrets

| Secret | Where |
|---|---|
| Google OAuth client id/secret | Secrets Manager `cosplayresources/<env>/google-oauth`, JSON keys `clientId`, `clientSecret` |
| Turnstile secret / site key | SSM `/turnstile/SECRET_KEY` (SecureString), `/turnstile/SITE_KEY` |
| SES sender | verified identity `no-reply@cosplayresources.nl` in eu-central-1 |
