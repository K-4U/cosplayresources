# link-federated-account

- **Called by** the frontend through the `findLinkCandidate`, `linkFederatedAccount`, `claimNativeUsername`, `importProviderAvatar`, `abandonFederatedSignup`, `beginConnectProvider` and `linkAdditionalProvider` operations.
- **Sending data to** Cognito (link, delete the shadow user, set a one-time link token) and S3 (`profile-pics/` for an imported social avatar).
- **Why:** lets a social sign-in join an existing native account after the person confirms it; the token then drives the custom-auth triggers.

## IAM permissions

Granted in `resource.ts` (`addToRolePolicy`, `bucket.grantPut`), on top of the CloudWatch Logs execution role. Cognito actions use `*` (not scoped to the pool).

| IAM action | Resource | Why |
|---|---|---|
| `cognito-idp:ListUsers` | `*` | finds the native account matching a verified email (link candidate lookup) |
| `cognito-idp:AdminGetUser` | `*` | reads a user's attributes (existing native account, federated shadow user, `custom:` link state, avatar `picture`) |
| `cognito-idp:AdminCreateUser` | `*` | creates the backend-owned account for `claimNativeUsername` (`MessageAction: SUPPRESS`, no email) |
| `cognito-idp:AdminSetUserPassword` | `*` | sets a random password on that claimed account |
| `cognito-idp:AdminInitiateAuth` | `*` | starts the auth flow with the one-time link token (`USER_POOL_CLIENT_ID`) |
| `cognito-idp:AdminLinkProviderForUser` | `*` | links the social identity to the native account |
| `cognito-idp:AdminUpdateUserAttributes` | `*` | sets/clears the one-time link token and related custom attributes |
| `cognito-idp:AdminDeleteUser` | `*` | deletes the federated shadow user after linking, or an abandoned federated sign-up |
| `s3:PutObject`, `s3:PutObjectLegalHold`, `s3:PutObjectRetention`, `s3:PutObjectTagging`, `s3:PutObjectVersionTagging`, `s3:Abort*` | storage bucket (`BUCKET_NAME`), objects under `profile-pics/*` | `importProviderAvatar` uploads the social avatar (`PutObjectCommand`) to `profile-pics/{sub}/`; list is what CDK `grantPut` emits, the handler only needs `s3:PutObject` |
