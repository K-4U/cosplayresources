# Mock changes (for the rest-sync agent)

Every edit to `src/testing/e2e-mock/**` made for tests is listed here, newest first, so it can be ported to the
Quarkus rewrite branch. Specs themselves should run unchanged there: they only use the UI and `window.__E2E_MOCK__`.

| Date | File | Change | Why |
|------|------|--------|-----|
| 2026-11-29 | `src/testing/e2e-mock/state.ts`, `auth.ts` | Mock users `cosplayer` and `maker2` get `groups: ['User']`, `moderator` gets `['User', 'Moderator']`, and `signUp()` creates users with `['User']` | Real Cognito adds every user to `User` on each sign-in (`amplify/auth/post-authentication/handler.ts`); with `groups: []` the mock treated members as guests, which switched off ~100 member tests |
