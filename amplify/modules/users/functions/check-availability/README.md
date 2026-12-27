# check-availability

- **Called by**
  - the frontend, through the `checkAvailability` query (public API key), from the sign-up form
- **Sending data to**
  - Cognito (AdminGetUser, ListUsers): only reads, and answers whether a username and an email are still free
- **Why:** the sign-up form can tell the person before they submit.

## IAM permissions

Granted in `resource.ts` (`addToRolePolicy`), on top of the CloudWatch Logs execution role.

| IAM action | Resource | Why |
|---|---|---|
| `cognito-idp:AdminGetUser` | `*` (code uses `*`, not scoped to the pool) | looks up the requested username in the user pool (`USER_POOL_ID`); found = taken, `UserNotFoundException` = free |
| `cognito-idp:ListUsers` | `*` (same) | lists users filtered by `email = "..."` (limit 1) to see if the email is taken |
