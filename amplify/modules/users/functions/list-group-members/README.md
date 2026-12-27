# list-group-members

- **Called by**
  - nothing in the frontend today: kept as Admin-only tooling
- **Sending data to**
  - nothing: reads from Cognito (ListUsersInGroup, all pages) the user ids of one group
- **Not public any more:** badges, pills and the opt-in checkboxes read `Profile.publicGroups` instead (kept in sync by `setUserGroup` / `setOwnGroup`'s `syncPublicGroups`). A 2026-12-09 security audit found this query reachable with only the public API key (`allow.publicApiKey(), allow.group('Admin')` is an OR, not a scope check), which let anyone list the members of any Cognito group, including `User`.
- **Why:** an Admin-only way to list every member of an arbitrary group (including ones with no badge/pill, like `User`), for future admin tooling.

## IAM permissions

Granted in `resource.ts` (`addToRolePolicy`), on top of the CloudWatch Logs execution role.

| IAM action | Resource | Why |
|---|---|---|
| `cognito-idp:ListUsersInGroup` | `*` (code uses `*`, not scoped to the pool) | `listMemberIds` pages through the members of the requested group in the user pool (`USER_POOL_ID`) and returns their `sub`s |
