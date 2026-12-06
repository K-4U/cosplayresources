# set-own-group

- **Called by** the frontend through the `setOwnGroup` mutation (any signed-in member).
- **Sending data to** Cognito (ListUsers, AdminAddUserToGroup, AdminRemoveUserFromGroup): puts the caller in a group or takes them out, the caller taken from the identity, never from the arguments.
- **Why:** members opt in to or leave Cosplayer / Photographer themselves. `auth/groups.ts` decides which groups are self-assignable; the Lambda refuses the rest.

## IAM permissions

Plus the default CloudWatch Logs role. Env: `USER_POOL_ID`. All calls go through `applyMembership` (`auth/cognitoGroups.ts`).

| IAM action | Resource | Why |
|---|---|---|
| `cognito-idp:ListUsers` | all (`*`) | Finds the caller's Cognito username from their `sub` (`Filter: sub = ...`) |
| `cognito-idp:AdminAddUserToGroup` | all (`*`) | Puts the caller in the group (`inGroup: true`) |
| `cognito-idp:AdminListGroupsForUser` | all (`*`) | When leaving, checks the caller is in the group before removing |
| `cognito-idp:AdminRemoveUserFromGroup` | all (`*`) | Takes the caller out of the group (`inGroup: false`) |
