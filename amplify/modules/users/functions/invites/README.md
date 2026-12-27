# invites

- **Called by**
  - the frontend, through `checkInvite` (anybody, on the sign-up page)
  - the frontend, through `listInvites` (Admin, `/admin/users/invites`)
  - the frontend, through `createInvite` (Admin, `/admin/users/invites`)
  - the frontend, through `revokeInvite` (Admin, `/admin/users/invites`)
- **Sending data to**
  - the invite table only: a plain CDK table in the auth stack, rules in `invites/invite-store.ts`
- **Why:** during the closed beta (`BETA`) one code admits one account. This Lambda never uses a code up: `pre-signup`, `post-confirmation` and `claimNativeUsername` do.
- `checkInvite` answers only `valid`, `unknown`, `used` or `revoked`, never who holds the code. Guessing one means trying 30^8 combinations.

## IAM permissions

Plus the default CloudWatch Logs role. Env: `INVITES_TABLE`.

| IAM action | Resource | Why |
|---|---|---|
| `dynamodb:GetItem` | invite table | `checkInvite` reads one code |
| `dynamodb:Scan` | invite table | `listInvites` reads all codes |
| `dynamodb:PutItem` | invite table | `createInvite`, only when the code does not exist yet |
| `dynamodb:UpdateItem` | invite table | `revokeInvite`, only while the code is open or held |
