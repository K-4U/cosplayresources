# notify-password-changed

- **Called by** the frontend through the `notifyPasswordChanged` mutation, right after a password was set or changed.
- **Sending data to** SES (an email to the address Cognito holds for the caller; the address comes from AdminGetUser, never from the client).
- **Why:** a security notice so an unexpected change is noticed.
- The subject, notice and footer use the account's Cognito locale.

## IAM permissions

Plus the default CloudWatch Logs role. Env: `USER_POOL_ID`, `APP_BASE_URL`.

| IAM action | Resource | Why |
|---|---|---|
| `cognito-idp:AdminGetUser` | User pool (`USER_POOL_ID`) | `AdminGetUserCommand` on the caller's username: reads `email` and `locale` for the notice |
| `ses:SendEmail` | SES identity `no-reply@cosplayresources.nl` (eu-central-1) | SESv2 `SendEmailCommand`: sends the security notice from that address |
| `ses:SendRawEmail` | SES identity `no-reply@cosplayresources.nl` (eu-central-1) | Granted in `resource.ts`, but the handler never sends raw email (unused) |
