# set-initial-password

- **Called by**
  - the frontend, through the `setInitialPassword` mutation (signed-in federated users)
- **Sending data to**
  - Cognito (AdminSetUserPassword, AdminUpdateUserAttributes): sets a first password once and stamps `custom:passwordSetAt`
- **Why:** social-only accounts can also get a native password; refused when one is already set.

## IAM permissions

Plus the default CloudWatch Logs role. Env: `USER_POOL_ID`.

| IAM action | Resource | Why |
|---|---|---|
| `cognito-idp:AdminGetUser` | all (`*`) | Reads the caller's attributes to refuse when `custom:passwordSetAt` is already set |
| `cognito-idp:AdminSetUserPassword` | all (`*`) | Sets the new password as permanent |
| `cognito-idp:AdminUpdateUserAttributes` | all (`*`) | Stamps `custom:passwordSetAt` after the password is set |
