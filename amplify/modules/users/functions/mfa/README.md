# mfa

- **Called by** the frontend through the `disableOwnMfa` mutation (any signed-in member, on themselves) and the `resetUserMfa` mutation (Admin only, never on themselves).
- **Sending data to** Cognito (AdminGetUser, AdminDeleteSoftwareToken, AdminUserGlobalSignOut, plus ListUsers, AdminListGroupsForUser and AdminRemoveUserFromGroup through `cognitoGroups.ts`): removes the TOTP factor, takes a staff role away from a user who may not hold it without TOTP and signs a reset or demoted user out everywhere.
- **Also sending data to** the AuditLog table (PutItem): one `UserMfa` row per turn-off, plus a `UserGroup` row per revoked role. **And** the target's Profile row (UpdateItem): re-mirrors `publicGroups` after a demotion (`syncPublicGroups`).
- **Also sending data to** the account owner by email (SES SendEmail): the tripwire, so the owner hears about every turn-off; a failed email never undoes the change.
- **Why:** turning TOTP off is server-side so the staff rule, the audit row and the email cannot be skipped. The rules are in `auth/mfa.ts`; enrolling is done by the client directly against Cognito, the promotion check is in `set-user-group` and `post-authentication` is the backstop.

## IAM permissions

Plus the default CloudWatch Logs role. Env: `USER_POOL_ID`, `APP_BASE_URL`, `AUDIT_TABLE`, `PROFILE_TABLE`.

| IAM action | Resource | Why |
|---|---|---|
| `cognito-idp:AdminGetUser` | the user pool | Reads the target's MFA settings and email (`mfaFactsOf`, `notifyUser`) |
| `cognito-idp:ListUsers` | the user pool | Finds the target's Cognito username from their `sub` (`getCognitoUsername`, for `resetUserMfa`) |
| `cognito-idp:AdminDeleteSoftwareToken` | the user pool | Removes the TOTP factor |
| `cognito-idp:AdminUserGlobalSignOut` | the user pool | Ends every session after a reset or a demotion, so no token keeps the staff role |
| `cognito-idp:AdminListGroupsForUser` | the user pool | Lists the target's groups to see which staff roles to revoke, and to recompute `publicGroups` |
| `cognito-idp:AdminRemoveUserFromGroup` | the user pool | Removes the staff role (Admin, Moderator) |
| `dynamodb:PutItem`, `BatchWriteItem`, `UpdateItem`, `DeleteItem`, `DescribeTable` (`grantWriteData`) | AuditLog table and its indexes | Writes the `UserMfa` and `UserGroup` audit rows; the handler only calls `PutItem`. |
| `dynamodb:PutItem`, `BatchWriteItem`, `UpdateItem`, `DeleteItem`, `DescribeTable` (`grantWriteData`) | Profile table and its indexes | Writes `publicGroups` on the target's Profile row; the handler only calls `UpdateItem`. |
| `ses:SendEmail`, `ses:SendRawEmail` | the `no-reply@cosplayresources.nl` SES identity | Emails the owner that two-step was turned off; the handler only calls `SendEmail` (v2), so `SendRawEmail` is unused |
