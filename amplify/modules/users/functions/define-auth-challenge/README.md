# define-auth-challenge

- **Called by**
  - Cognito (DefineAuthChallenge trigger), for a CUSTOM_AUTH sign-in
- **Sending data to**
  - Cognito: tells it to issue one CUSTOM_CHALLENGE and then tokens, or to fail
- **Why:** single-shot passwordless re-login into the native account right after `link-federated-account` linked a social identity.
- Works together with `create-auth-challenge` and `verify-auth-challenge-response`.

## IAM permissions

None beyond the default execution role (CloudWatch Logs only). `resource.ts` adds no policy and the handler makes no AWS SDK calls.
