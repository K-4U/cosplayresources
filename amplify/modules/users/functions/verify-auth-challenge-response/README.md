# verify-auth-challenge-response

- **Called by**
  - Cognito (VerifyAuthChallengeResponse trigger), with the answer to the custom challenge
- **Sending data to**
  - Cognito: reads `custom:linkToken` / `custom:linkTokenExp` of the user, answers correct or not, and clears the token after a match
- **Why:** the security gate of the post-link silent sign-in; a token works once and for 60 seconds.

## IAM permissions

Plus the default CloudWatch Logs role.

| IAM action | Resource | Why |
|---|---|---|
| `cognito-idp:AdminGetUser` | all (`*`) | Reads `custom:linkToken` / `custom:linkTokenExp` fresh from the user to compare with the answer. `*` in code (pool not scoped) |
| `cognito-idp:AdminUpdateUserAttributes` | all (`*`) | Blanks both attributes after a correct answer so the token is single-use. Same `*` |
