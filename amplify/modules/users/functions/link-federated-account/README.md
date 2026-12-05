# link-federated-account

- **Called by** the frontend through the `findLinkCandidate`, `linkFederatedAccount`, `claimNativeUsername`, `importProviderAvatar`, `abandonFederatedSignup`, `beginConnectProvider` and `linkAdditionalProvider` operations.
- **Sending data to** Cognito (link, delete the shadow user, set a one-time link token) and S3 (`profile-pics/` for an imported social avatar).
- **Why:** lets a social sign-in join an existing native account after the person confirms it; the token then drives the custom-auth triggers.
