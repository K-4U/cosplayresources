# verify-auth-challenge-response

- **Called by** Cognito (VerifyAuthChallengeResponse trigger) with the answer to the custom challenge.
- **Sending data to** Cognito: reads `custom:linkToken` / `custom:linkTokenExp` of the user, answers correct or not, and clears the token after a match.
- **Why:** the security gate of the post-link silent sign-in; a token works once and for 60 seconds.
