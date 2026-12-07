# set-user-group

- **Called by** the frontend through the `setUserGroup` mutation (Admin only).
- **Sending data to** Cognito (ListUsers, AdminAddUserToGroup, AdminRemoveUserFromGroup): adds a user to a group or removes them.
- **Also sending data to** the AuditLog table (PutItem): one `UserGroup` row per change, the actor from the identity.
- **Why:** the admin page manages Moderator and Admin membership. The Lambda re-checks the caller's Admin group.

## IAM permissions

Plus the default CloudWatch Logs role. Env: `USER_POOL_ID`, `AUDIT_TABLE`. All calls go through `applyMembership` (`auth/cognitoGroups.ts`).

| IAM action | Resource | Why |
|---|---|---|
| `cognito-idp:ListUsers` | all (`*`) | Finds the target's Cognito username from their `sub` (`Filter: sub = ...`) |
| `cognito-idp:AdminAddUserToGroup` | all (`*`) | Adds the target user to the group (`inGroup: true`) |
| `cognito-idp:AdminListGroupsForUser` | all (`*`) | When removing, checks the target is in the group first |
| `cognito-idp:AdminRemoveUserFromGroup` | all (`*`) | Removes the target user from the group (`inGroup: false`) |
| `dynamodb:PutItem`, `BatchWriteItem`, `UpdateItem`, `DeleteItem`, `DescribeTable` (`grantWriteData`) | AuditLog table and its indexes | Writes the audit row of the group change (`entityType: 'UserGroup'`, actor = the Admin caller from the identity); the handler only calls `PutItem`. |
