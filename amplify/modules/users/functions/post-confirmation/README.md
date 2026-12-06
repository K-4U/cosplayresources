# post-confirmation

- **Called by** Cognito (PostConfirmation trigger) once a user confirms their email (PostConfirmation_ConfirmSignUp only).
- **Sending data to** Cognito: adds the new user to the default User group.
- **Why:** every native account starts with the permissions of the User group.

## IAM permissions

Plus the default CloudWatch Logs role.

| IAM action | Resource | Why |
|---|---|---|
| `cognito-idp:AdminAddUserToGroup` | all (`*`) | `AdminAddUserToGroupCommand` puts the confirmed user in the `User` group. `*` in code (pool not scoped) |
