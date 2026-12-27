# post-authentication

- **Called by**
  - Cognito (PostAuthentication trigger), after every successful sign-in
- **Sending data to**
  - Cognito: sets `custom:lastSeen` on the user, adds them to the default User group and, while `STAFF_MFA_ENFORCED` is on, removes a staff group (Admin/Moderator) from a user whose TOTP is gone
- **Why:** federated (social) users skip PostConfirmation, so the group is ensured here on every sign-in. The staff check is a backstop for TOTP turned off straight through the Cognito API, which no Lambda sees (the `mfa` Lambda covers the app's own paths; the rule is in `auth/mfa.ts`). Cognito only: this trigger cannot reach the data tables, so a Profile badge may linger until the next group sync.

## IAM permissions

Plus the default CloudWatch Logs role.

| IAM action | Resource | Why |
|---|---|---|
| `cognito-idp:AdminUpdateUserAttributes` | all (`*`) | Sets `custom:lastSeen` on the signing-in user. `*` in code (pool not scoped) |
| `cognito-idp:AdminAddUserToGroup` | all (`*`) | Adds the user to the `User` group on every sign-in (federated users skip PostConfirmation). `*` in code (pool not scoped) |
| `cognito-idp:AdminGetUser` | all (`*`) | Reads the user's MFA settings for the staff MFA check. `*` in code (pool not scoped) |
| `cognito-idp:AdminListGroupsForUser` | all (`*`) | Lists the user's groups to see whether they hold a staff role. `*` in code (pool not scoped) |
| `cognito-idp:AdminRemoveUserFromGroup` | all (`*`) | Removes the staff role from a user without TOTP. `*` in code (pool not scoped) |
