# custom-message

- **Called by**
  - Cognito (CustomMessage trigger), when it is about to send a sign-up, resend-code or forgot-password email
- **Sending data to**
  - Cognito: the response carries the branded subject and HTML body (built by `users/email-builder.ts`); Cognito delivers it through SES
- **Why:** the default Cognito emails are plain; other trigger sources keep Cognito's default text.
- Signup and resend messages use the requested language, falling back to the user's Cognito locale and then Dutch.
- Password reset and invitation messages use the account's Cognito locale, falling back to the requested language and then Dutch.

## IAM permissions

None beyond the default execution role (CloudWatch Logs only). `resource.ts` adds no policy and the handler makes no AWS SDK calls; Cognito sends the email itself.
