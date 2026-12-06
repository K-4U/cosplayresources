# welcome-email

- **Called by** the Profile table's INSERT stream after a member finishes profile setup, including social signup.
- **Sending data to** SES: the profile username resolves the Cognito account; its `sub` must match the profile owner. The verified address and language come from Cognito.
- **Why:** welcome the member with their username and links to tips, stores and their profile.
- A marker on the Profile suppresses repeat stream deliveries after a successful send. SES has no idempotency key, so a failure between delivery and saving the marker can still cause a duplicate.
- Failed stream batches are logged and sent to the `WelcomeEmailFailures` SQS queue after retries.
