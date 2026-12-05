# set-initial-password

- **Called by** the frontend through the `setInitialPassword` mutation (signed-in federated users).
- **Sending data to** Cognito (AdminSetUserPassword, AdminUpdateUserAttributes): sets a first password once and stamps `custom:passwordSetAt`.
- **Why:** social-only accounts can also get a native password; refused when one is already set.
