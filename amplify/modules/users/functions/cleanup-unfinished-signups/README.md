# cleanup-unfinished-signups

- **Called by** an EventBridge schedule, once a day.
- **Sending data to** Cognito (AdminDeleteUser) and the Profile table (DeleteItem): removes accounts older than 30 days that never set a password, and their Profile row.
- **Why:** abandoned sign-ups would otherwise block usernames and emails for ever.
