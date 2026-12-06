# cleanup-unfinished-signups

- **Called by** an EventBridge schedule, once a day.
- **Sending data to** Cognito (AdminDeleteUser) and the Profile table (DeleteItem): removes accounts older than 30 days that never set a password, and their Profile row.
- **Why:** abandoned sign-ups would otherwise block usernames and emails for ever.

## IAM permissions

Granted in `resource.ts` (`addToRolePolicy`), on top of the CloudWatch Logs execution role.

| IAM action | Resource | Why |
|---|---|---|
| `cognito-idp:ListUsers` | `*` (code uses `*`, not scoped to the pool) | pages through every user in the pool (`USER_POOL_ID`) to find accounts older than 30 days without `custom:passwordSetAt` |
| `cognito-idp:AdminDeleteUser` | `*` (same) | deletes each such unfinished account |
| `dynamodb:DeleteItem` | Profile table (`PROFILE_TABLE_NAME`) ARN | deletes the deleted user's Profile row, keyed by `sub` |
