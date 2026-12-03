# Mock changes (for the rest-sync agent)

Every edit to `src/testing/e2e-mock/**` made for tests is listed here, newest first, so it can be ported to the
Quarkus rewrite branch. Specs themselves should run unchanged there: they only use the UI and `window.__E2E_MOCK__`.

| Date | File | Change | Why |
|------|------|--------|-----|
| 2026-12-02 | `src/testing/e2e-mock/state.ts` | Seeded `store-1` now has `published: true` | Stores follow the tip rule (only an explicit `true` is published); there is no legacy handling for stores without the flag |
| 2026-12-01 | `src/testing/e2e-mock/data.ts`, `state.ts` | New `Draft` model (composite identifier `entityType` + `entityId`, seeded empty). Nothing else: drafts are plain model rows | Generic draft system (`src/drafts/`): autosaved working copies of tips, stores and news live in `Draft`; the live row is created on first publish |
| 2026-11-30 | `src/testing/e2e-mock/data.ts`, `state.ts`, `tests/e2e/fixtures/mock-mode.ts` | `UserSettings` model replaced by `ModuleSettings` (one row per `userId` + `moduleKey`, JSON `values`). The mock now supports composite identifiers (`identifierFieldsByModel` takes a field list); seeds hold one `User` row per mock user; the fixture seeds the `cosplay-module-settings` localStorage cache instead of `cosplay-settings` | Per-user preferences moved into per-module settings (`useSettings`); the old model and storage key no longer exist |
| 2026-11-29 | `src/testing/e2e-mock/state.ts`, `auth.ts` | Mock users `cosplayer` and `maker2` get `groups: ['User']`, `moderator` gets `['User', 'Moderator']`, and `signUp()` creates users with `['User']` | Real Cognito adds every user to `User` on each sign-in (`amplify/auth/post-authentication/handler.ts`); with `groups: []` the mock treated members as guests, which switched off ~100 member tests |
