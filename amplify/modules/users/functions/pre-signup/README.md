# pre-signup

- **Called by**
  - Cognito (PreSignUp trigger), before a sign-up is created
- **Sending data to**
  - Cloudflare Turnstile (siteverify): checks the CAPTCHA token; the secret key is read from SSM (`/turnstile/*`)
  - the invite table (UpdateItem), closed beta only (`BETA`): holds the invite code of `clientMetadata.inviteCode` for this sign-up, or refuses it with `INVITE_INVALID`
- Native sign-ups must pass the CAPTCHA; social sign-ups pass untouched and are linked later by `link-federated-account`.

## IAM permissions

Plus the default CloudWatch Logs role.

| IAM action | Resource | Why |
|---|---|---|
| `ssm:GetParameter` | SSM parameters `arn:aws:ssm:*:*:parameter/turnstile/*` | `GetParameterCommand` (with decryption) reads `/turnstile/SECRET_KEY` for the Turnstile siteverify call; only when `TURNSTILE_USE_REAL_KEY` is `true` (main branch) |
| `dynamodb:UpdateItem` | invite table (`INVITES_TABLE`) | Conditional `open` to `reserved` (`invites/invite-store.ts`) |
