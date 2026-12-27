# cleanup-unfinished-signups

- **Called by**
  - an EventBridge schedule, once a day
- **Sending data to**
  - Cognito (AdminDeleteUser): removes accounts older than 30 days that never set a password
  - the Profile table (DeleteItem): removes the Profile row of those accounts
  - the invite table (Scan, DeleteItem), only once `BETA` is false: deletes every invite row, never the table
- **Why:** abandoned sign-ups would otherwise block usernames and emails for ever.

## IAM permissions

Granted in `resource.ts` (`addToRolePolicy`), on top of the CloudWatch Logs execution role.

| IAM action | Resource | Why |
|---|---|---|
| `cognito-idp:ListUsers` | `*` (code uses `*`, not scoped to the pool) | pages through every user in the pool (`USER_POOL_ID`) to find accounts older than 30 days without `custom:passwordSetAt` |
| `cognito-idp:AdminDeleteUser` | `*` (same) | deletes each such unfinished account |
| `dynamodb:DeleteItem` | Profile table (`PROFILE_TABLE_NAME`) ARN | deletes the deleted user's Profile row, keyed by `sub` |
| `dynamodb:Scan` | invite table (`INVITES_TABLE`) | finds the invite rows once the closed beta is over |
| `dynamodb:DeleteItem` | invite table (`INVITES_TABLE`) | deletes each of those rows |
