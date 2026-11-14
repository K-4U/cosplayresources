# Playwright no-backend suite

## What this mode is

- Frontend E2E run with mocked network handlers.
- No backend dependency: `aws-amplify/auth`, `@/api/client` and `@/api/storage` are aliased to `frontend/src/testing/e2e-mock/`.
- Goal: fast, deterministic checks for UI flow, routing, guards, permissions, empty/loading/error states.

## Run locally

- Run everything below from `frontend/`.
- Install deps: `npm install`
- Run suite:
  - Preferred script: `npm run test:e2e:mock`
  - Raw Playwright command: `npx playwright test -c playwright.config.ts`
- Useful variants:
  - Headed: `npm run test:e2e:mock:headed`
  - Debug: `npx playwright test -c playwright.config.ts --debug`

## Persona / fixture model

- `guest`
  - No authenticated session.
  - Fixture data scoped to public reads + guest-visible UI only.
- `user`
  - Authenticated standard user.
  - Fixture data includes owned/non-owned entities to validate owner vs non-owner behavior.
- `admin`
  - Authenticated admin user (admin group claims).
  - Fixture data unlocks admin routes/actions and permission checks.

Rules:

- Keep fixture IDs stable across personas when representing same entity.
- Keep each persona fixture minimal, explicit, and isolated.

## Adding or updating mock handlers

When new frontend functionality lands:

1. Find new/changed API calls (GraphQL operations, REST paths, query params, status codes).
2. Add/update matching mock handlers in no-backend suite handler registry.
3. Return persona-aware responses for `guest`, `user`, `admin` (success + relevant failure states).
4. Update fixtures used by those handlers.
5. Add/adjust Playwright assertions for all affected personas.
6. Re-run `@no-backend` suite before merge.

## Scope limit (important)

- No-backend suite is **not** replacement for real backend smoke tests.
- Keep real-backend smoke tests for integration truth:
  - auth/session behavior against real Cognito
  - real AppSync/DynamoDB contract behavior
  - IAM/authorization enforcement
  - infra/runtime regressions that mocks cannot catch
