# notify-password-changed

- **Called by** the frontend through the `notifyPasswordChanged` mutation, right after a password was set or changed.
- **Sending data to** SES (an email to the address Cognito holds for the caller; the address comes from AdminGetUser, never from the client).
- **Why:** a security notice so an unexpected change is noticed.
- The subject, notice and footer use the account's Cognito locale.
