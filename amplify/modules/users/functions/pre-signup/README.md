# pre-signup

- **Called by** Cognito (PreSignUp trigger) before a sign-up is created.
- **Sending data to** Cloudflare Turnstile (siteverify) to check the CAPTCHA token; the secret key is read from SSM (/`turnstile/*`).
- Native sign-ups must pass the CAPTCHA; social sign-ups pass untouched and are linked later by `link-federated-account`.

## IAM permissions

Plus the default CloudWatch Logs role.

| IAM action | Resource | Why |
|---|---|---|
| `ssm:GetParameter` | SSM parameters `arn:aws:ssm:*:*:parameter/turnstile/*` | `GetParameterCommand` (with decryption) reads `/turnstile/SECRET_KEY` for the Turnstile siteverify call; only when `TURNSTILE_USE_REAL_KEY` is `true` (main branch) |
