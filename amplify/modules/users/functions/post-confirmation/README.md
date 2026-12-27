# post-confirmation

- **Called by**
  - Cognito (PostConfirmation trigger), once a user confirms their email (PostConfirmation_ConfirmSignUp only)
- **Sending data to**
  - Cognito: adds the new user to the default User group
  - the invite table, closed beta only (`BETA`): marks the held invite as used. Without one (revoked, or taken after it lapsed) the account is deleted and the sign-up fails with `INVITE_INVALID`
- **Why:** every native account starts with the permissions of the User group.

## IAM permissions

Plus the default CloudWatch Logs role.

| IAM action | Resource | Why |
|---|---|---|
| `cognito-idp:AdminAddUserToGroup` | all (`*`) | `AdminAddUserToGroupCommand` puts the confirmed user in the `User` group. `*` in code (pool not scoped) |
| `cognito-idp:AdminDeleteUser` | all (`*`) | Deletes the just confirmed user when their invite is gone |
| `dynamodb:Scan` | invite table (`INVITES_TABLE`) | Finds the invite held by this username (small table, no index) |
| `dynamodb:UpdateItem` | invite table | Conditional `reserved` to `used` |
