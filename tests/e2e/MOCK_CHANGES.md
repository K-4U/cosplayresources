# Mock changes (for the rest-sync agent)

Every edit to `src/testing/e2e-mock/**` made for tests is listed here, newest first, so it can be ported to the
Quarkus rewrite branch. Specs themselves should run unchanged there: they only use the UI and `window.__E2E_MOCK__`.

| Date | File | Change | Why |
|------|------|--------|-----|
| 2026-12-02 | `src/testing/e2e-mock/data.ts` | New mutation mock `softDeleteComment({id, reason})` (same permission check as the Lambda: author, Moderator or Admin; writes an `AuditLog` row with `targetUserId`, `entityPath`, `oldValue`, `reason`; then blanks `content`, removes `owner` and `commentType`, sets `deleted`). Model APIs now answer secondary-index queries `list<Model>By<Field>({field}, {filter, nextToken})` as a plain list filtered on that field | Comments are deleted through the server-side `softDeleteComment` mutation (raw delete is disabled on the model); the moderator views read the audit trail through `listAuditLogByEntityId` and `listAuditLogByTargetUserId` |
| 2026-11-30 | `src/testing/e2e-mock/data.ts`, `state.ts`, `tests/e2e/fixtures/mock-mode.ts` | `UserSettings` model replaced by `ModuleSettings` (one row per `userId` + `moduleKey`, JSON `values`). The mock now supports composite identifiers (`identifierFieldsByModel` takes a field list); seeds hold one `User` row per mock user; the fixture seeds the `cosplay-module-settings` localStorage cache instead of `cosplay-settings` | Per-user preferences moved into per-module settings (`useSettings`); the old model and storage key no longer exist |
| 2026-11-29 | `src/testing/e2e-mock/state.ts`, `auth.ts` | Mock users `cosplayer` and `maker2` get `groups: ['User']`, `moderator` gets `['User', 'Moderator']`, and `signUp()` creates users with `['User']` | Real Cognito adds every user to `User` on each sign-in (`amplify/auth/post-authentication/handler.ts`); with `groups: []` the mock treated members as guests, which switched off ~100 member tests |
