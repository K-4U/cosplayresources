# soft-delete-comment

- **Called by** the frontend through the `softDeleteComment` mutation (signed-in users).
- **Sending data to** the Comment table (content emptied, deleted set) and the AuditLog table (original author and text), in one DynamoDB transaction. The steps are built by `softDeleteSteps` in `amplify/modules/comments/comment-moderation.ts`, the same code the `feedback` Lambda's comment adapter runs when a moderator confirms a report with a removal.
- **Why:** the only path that can delete a comment; it is idempotent and the audit row keeps what was said.
