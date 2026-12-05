# notifications

- **Called by** an SQS queue, fed by a rule on the notification bus that `notify()` puts events on (a failed message goes to a dead-letter queue after 5 tries, with an alarm).
- **Sending data to** the Notification table through AppSync (so the owner's subscriptions fire); reads ModuleSettings and Cognito groups for recipients.
- **Why:** the one place that validates a request, picks the recipients, applies their switches and stores the row.
