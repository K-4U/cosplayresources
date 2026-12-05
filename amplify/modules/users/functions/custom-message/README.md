# custom-message

- **Called by** Cognito (CustomMessage trigger) when it is about to send a sign-up, resend-code or forgot-password email.
- **Sending data to** Cognito: the response carries the branded subject and HTML body (built by `users/email-builder.ts`); Cognito delivers it through SES.
- **Why:** the default Cognito emails are plain; other trigger sources keep Cognito's default text.
