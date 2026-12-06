# list-group-members

- **Called by** the frontend through the `listGroupMembers` query (public API key).
- **Sending data to** nothing; reads from Cognito (ListUsersInGroup, all pages) the user ids of one group.
- **Why:** badges next to avatars and profiles, and the opt-in checkboxes read who is in Admin, Moderator, Cosplayer and Photographer.

## IAM permissions

Granted in `resource.ts` (`addToRolePolicy`), on top of the CloudWatch Logs execution role.

| IAM action | Resource | Why |
|---|---|---|
| `cognito-idp:ListUsersInGroup` | `*` (code uses `*`, not scoped to the pool) | `listMemberIds` pages through the members of the requested group in the user pool (`USER_POOL_ID`) and returns their `sub`s |
