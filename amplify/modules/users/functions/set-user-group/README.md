# set-user-group

- **Called by** the frontend through the `setUserGroup` mutation (Admin only).
- **Sending data to** Cognito (ListUsers, AdminGetUser, AdminAddUserToGroup, AdminRemoveUserFromGroup, AdminListGroupsForUser): adds a user to a group or removes them.
- **Also sending data to** the AuditLog table (PutItem): one `UserGroup` row per change, the actor from the identity.
- **Also sending data to** the target's Profile row (UpdateItem): mirrors their badge/pill-worthy Cognito groups onto `publicGroups` (`syncPublicGroups`, `auth/cognitoGroups.ts`), so the frontend reads badges from the Profile instead of asking Cognito (no more public `listGroupMembers`).
- **Why:** the admin page manages Moderator and Admin membership. The Lambda re-checks the caller's Admin group, and refuses a staff group (Admin, Moderator) with `MFA_REQUIRED` unless the target has TOTP or no password login (`auth/mfa.ts`).

## IAM permissions

Plus the default CloudWatch Logs role. Env: `USER_POOL_ID`, `AUDIT_TABLE`, `PROFILE_TABLE`. All calls go through `applyMembership` / `syncPublicGroups` (`auth/cognitoGroups.ts`).

| IAM action | Resource | Why |
|---|---|---|
| `cognito-idp:ListUsers` | all (`*`) | Finds the target's Cognito username from their `sub` (`Filter: sub = ...`) |
| `cognito-idp:AdminGetUser` | all (`*`) | Reads the target's MFA settings and identities (`describeMfa`) before adding them to a staff group |
| `cognito-idp:AdminAddUserToGroup` | all (`*`) | Adds the target user to the group (`inGroup: true`) |
| `cognito-idp:AdminListGroupsForUser` | all (`*`) | When removing, checks the target is in the group first; also re-read after every change to recompute `publicGroups` |
| `cognito-idp:AdminRemoveUserFromGroup` | all (`*`) | Removes the target user from the group (`inGroup: false`) |
| `dynamodb:PutItem`, `BatchWriteItem`, `UpdateItem`, `DeleteItem`, `DescribeTable` (`grantWriteData`) | AuditLog table and its indexes | Writes the audit row of the group change (`entityType: 'UserGroup'`, actor = the Admin caller from the identity); the handler only calls `PutItem`. |
| `dynamodb:PutItem`, `BatchWriteItem`, `UpdateItem`, `DeleteItem`, `DescribeTable` (`grantWriteData`) | Profile table and its indexes | Writes `publicGroups` on the target's Profile row; the handler only calls `UpdateItem` (conditional on the row existing — a user with no Profile yet is simply skipped). |

