# create-auth-challenge

- **Called by**
  - Cognito (CreateAuthChallenge trigger), when `define-auth-challenge` asks for the custom challenge
- **Sending data to**
  - Cognito: a dummy public parameter only (Cognito rejects an empty one); no secret leaves here
- The frontend already holds the one-time link token and answers with it; `verify-auth-challenge-response` checks it.

## IAM permissions

None beyond the default execution role (CloudWatch Logs only). `resource.ts` adds no policy and the handler makes no AWS SDK calls.
