# log-audit-event

- **Called by** the frontend through the `logAuditEvent` mutation (signed-in users).
- **Sending data to** the AuditLog table (PutItem), with the actor taken from the caller's identity, never from the arguments.
- **Why:** admin and moderator actions leave a trail; values are cut to the maximum audit length.

## IAM permissions

Granted by `auditTable.grantWriteData(lambda)` in `resource.ts` (CDK grant), on top of the CloudWatch Logs execution role. The handler only calls `PutItem` (`dynamo.put`); the grant is broader than that.

| IAM action | Resource | Why |
|---|---|---|
| `dynamodb:PutItem` | AuditLog table (`AUDIT_TABLE`) and its indexes | writes the new audit row (the only call the handler makes) |
| `dynamodb:BatchWriteItem`, `dynamodb:UpdateItem`, `dynamodb:DeleteItem`, `dynamodb:DescribeTable` | AuditLog table and its indexes | not used by the handler; included by CDK `grantWriteData` |
