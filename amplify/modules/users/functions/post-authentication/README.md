# post-authentication

- **Called by** Cognito (PostAuthentication trigger) after every successful sign-in.
- **Sending data to** Cognito: sets `custom:lastSeen` on the user and adds them to the default User group.
- **Why:** federated (social) users skip PostConfirmation, so the group is ensured here on every sign-in.

## IAM permissions

Plus the default CloudWatch Logs role.

| IAM action | Resource | Why |
|---|---|---|
| `cognito-idp:AdminUpdateUserAttributes` | all (`*`) | Sets `custom:lastSeen` on the signing-in user. `*` in code (pool not scoped) |
| `cognito-idp:AdminAddUserToGroup` | all (`*`) | Adds the user to the `User` group on every sign-in (federated users skip PostConfirmation). `*` in code (pool not scoped) |
