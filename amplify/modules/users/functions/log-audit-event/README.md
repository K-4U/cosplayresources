# log-audit-event

- **Called by** the frontend through the `logAuditEvent` mutation (signed-in users).
- **Sending data to** the AuditLog table (PutItem), with the actor taken from the caller's identity, never from the arguments.
- **Why:** admin and moderator actions leave a trail; values are cut to the maximum audit length.
