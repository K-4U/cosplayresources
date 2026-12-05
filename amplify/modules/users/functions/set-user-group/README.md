# set-user-group

- **Called by** the frontend through `setUserGroup` (Admin only) and `listGroupMembers` (public API key).
- **Sending data to** Cognito (ListUsersInGroup, AdminAddUserToGroup, AdminRemoveUserFromGroup): lists the user ids of a group, or adds / removes one user.
- **Why:** the admin page manages Moderator and Admin membership; the Lambda re-checks the caller's Admin group.
