# comment-notifier

- **Called by** the Comment table stream (INSERT only).
- **Sending data to** the notification bus (EventBridge) through `notify()`: the owner of the page and the author of the comment that was answered.
- **Why:** comments are written by the browser through AppSync, so the stream is the one place that sees every new comment. Only reads tables.
