# welcome-email

- **Called by**
  - the Profile table's INSERT stream, after a member finishes profile setup, including social signup
- **Sending data to**
  - SES: the profile username resolves the Cognito account; its `sub` must match the profile owner. The verified address and language come from Cognito
- **Why:** welcome the member with their username and links to tips, stores and their profile.
- A profile created by a data migration (`#shared/migrated`) gets no mail.
- A marker on the Profile suppresses repeat stream deliveries after a successful send. SES has no idempotency key, so a failure between delivery and saving the marker can still cause a duplicate.
- Failed stream batches are logged and sent to the `WelcomeEmailFailures` SQS queue after retries.

## IAM permissions

Plus the default CloudWatch Logs role. Env: `PROFILE_TABLE`, `USER_POOL_ID`, `APP_BASE_URL`.

| IAM action | Resource | Why |
|---|---|---|
| `dynamodb:GetItem` | Profile table (`PROFILE_TABLE`) | Reads the Profile row by `userId`: username and the `_welcomeEmailSentAt` marker |
| `dynamodb:UpdateItem` | Profile table (`PROFILE_TABLE`) | Writes `_welcomeEmailSentAt` after a send (conditional on the row existing) |
| `dynamodb:DescribeStream` | Profile table stream | Implicit from `DynamoEventSource` (CDK `grantStreamRead`): reads the INSERT stream that triggers the Lambda |
| `dynamodb:GetRecords` | Profile table stream | Implicit from `DynamoEventSource` (CDK `grantStreamRead`): reads the INSERT stream that triggers the Lambda |
| `dynamodb:GetShardIterator` | Profile table stream | Implicit from `DynamoEventSource` (CDK `grantStreamRead`): reads the INSERT stream that triggers the Lambda |
| `dynamodb:ListStreams` | Profile table stream | Implicit from `DynamoEventSource` (CDK `grantStreamRead`): reads the INSERT stream that triggers the Lambda |
| `sqs:SendMessage` | `WelcomeEmailFailures` queue | Implicit from the `SqsDlq` on-failure destination: failed batches go there after 3 retries |
| `cognito-idp:AdminGetUser` | User pool (`USER_POOL_ID`) | Resolves the profile username to the account: `sub`, email, verified flag, locale |
| `ses:SendEmail` | SES identities `*` in eu-central-1 of this account, only when `ses:FromAddress` is `no-reply@cosplayresources.nl` | SESv2 `SendEmailCommand` sends the welcome email; identity wildcard, sender pinned by the condition |
