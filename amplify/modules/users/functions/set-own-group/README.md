# set-own-group

- **Called by** the frontend through the `setOwnGroup` mutation (any signed-in member).
- **Sending data to** Cognito (ListUsers, AdminAddUserToGroup, AdminRemoveUserFromGroup, AdminListGroupsForUser): puts the caller in a group or takes them out, the caller taken from the identity, never from the arguments.
- **Also sending data to** the AuditLog table (PutItem): one `UserGroup` row per change, the actor from the identity.
- **Also sending data to** the caller's own Profile row (UpdateItem): mirrors their badge/pill-worthy Cognito groups onto `publicGroups` (`syncPublicGroups`, `auth/cognitoGroups.ts`), so the frontend reads badges from the Profile instead of asking Cognito (no more public `listGroupMembers`).
- **Why:** members opt in to or leave Cosplayer / Photographer themselves. `auth/groups.ts` decides which groups are self-assignable; the Lambda refuses the rest.

## IAM permissions

Plus the default CloudWatch Logs role. Env: `USER_POOL_ID`, `AUDIT_TABLE`, `PROFILE_TABLE`, `METRICS_TABLE`. All calls go through `applyMembership` / `syncPublicGroups` (`auth/cognitoGroups.ts`).

| IAM action | Resource | Why |
|---|---|---|
| `cognito-idp:ListUsers` | all (`*`) | Finds the caller's Cognito username from their `sub` (`Filter: sub = ...`) |
| `cognito-idp:AdminAddUserToGroup` | all (`*`) | Puts the caller in the group (`inGroup: true`) |
| `cognito-idp:AdminListGroupsForUser` | all (`*`) | When leaving, checks the caller is in the group before removing; also re-read after every change to recompute `publicGroups` |
| `cognito-idp:AdminRemoveUserFromGroup` | all (`*`) | Takes the caller out of the group (`inGroup: false`) |
| `dynamodb:PutItem`, `BatchWriteItem`, `UpdateItem`, `DeleteItem`, `DescribeTable` (`grantWriteData`) | AuditLog table and its indexes | Writes the audit row of the group change (`entityType: 'UserGroup'`, actor = the caller from the identity); the handler only calls `PutItem`. |
| `dynamodb:PutItem`, `BatchWriteItem`, `UpdateItem`, `DeleteItem`, `DescribeTable` (`grantWriteData`) | Profile table and its indexes | Writes `publicGroups` on the caller's own Profile row; the handler only calls `UpdateItem` (conditional on the row existing). |
