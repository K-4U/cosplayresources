# Copilot Instructions

## Stack

- **Frontend**: Vue 3 (Composition API, `<script setup lang="ts">`) + Vuetify 4 + Tailwind CSS 4, in `frontend/`
- **Backend**: Quarkus (Java 21, Maven) on AWS Lambda in `backend/` — REST API behind an API Gateway HTTP API with a
  Cognito JWT authorizer, plus named Lambda handlers for Cognito triggers, the cleanup job and screenshots, and one
  Node 22 function (`backend/featured-resize`, sharp) that resizes featured photos
- **Infrastructure**: AWS CDK in Java, in `infra/` (Cognito, DynamoDB, S3 + CloudFront, API Gateway, Lambda)
- **Auth (frontend)**: `aws-amplify` library for Cognito sign-in flows only — data and storage use the REST client in
  `frontend/src/api/`
- **State**: Pinia stores in `frontend/src/stores/`
- **Routing**: `unplugin-vue-router` (file-based routing from `frontend/src/views/` and `frontend/src/modules/*/views/`)
- **i18n**: `vue-i18n` with locale files in `frontend/src/locales/`
- **Permissions**: CASL (`@casl/ability`, `@casl/vue`)
- Package manager: **npm only** (`preinstall` enforces this via `only-allow`). The app is the `frontend/` package;
  the root `package.json` only holds tooling (CDK CLI, data migration, Chromium and sharp layer builds, esbuild for
  the featured-resize function)
- Build: root `pom.xml` aggregates `backend/` (Quarkus) and `infra/` (CDK); the CDK deploy builds and ships
  backend, frontend and infrastructure together

## Commands

```bash
npm install                   # Root tooling: CDK CLI, migration script, Chromium layer download
cd frontend && npm install    # Frontend dependencies
cd frontend && npm run dev    # Start Vite dev server (Don't ever run this)
cd frontend && npm run build  # Type-check + build (vue-tsc -b && vite build)
cd frontend && npm run test:unit    # Vitest: permission policy (CASL), module settings, drafts, REST gateway (no browser, no AWS)
cd frontend && npm run test:e2e:mock # Playwright on a static mock-mode build (no dev server); E2E_PORT=<n> for a private port
just e2e                      # e2e while developing: only specs touching your changes (or name them: `just e2e mock-navigation`)
just e2e-all                  # full e2e suite: ONCE at the end of a change, in the background
./mvnw verify                 # Build + test backend and infra (root Maven aggregator)
just api-types                # Regenerate frontend/src/api/openapi.d.ts from the Quarkus OpenAPI document
just synth                    # cdk synth; also builds the backend zips and the frontend (local only)
just test-search               # Search Lambda (Python + tantivy) pytest; CI runs it only when backend/search/ changes
just lambda-test              # Unit tests of the Node featured-resize function (needs root npm install)
just check                    # Maven verify + Lambda tests + frontend type-check
cdk deploy                    # Build + deploy infra, backend and frontend together (Don't ever run this)
```

## Rules

- **Production does not exist yet** — the site is not live and ALL data (sandbox, dev) is volatile. No backfills, data
  migrations, legacy/"existing rows" handling or compatibility clauses, and no todo for them. The user says when they go
  live and when to start thinking about prod data; until then nothing needs preserving.
- **NEVER commit** — user commits manually. No exceptions. No `git add`, no `git commit`, no `git push`. Ever.
- **Always use `git mv`** when moving or renaming files — never delete + recreate
- **E2E speed** — run `just e2e` (targeted) while developing, `just e2e-all` once at the end in the background; never
  the full suite after every edit (see `frontend/tests/e2e/README.md`)
- **Never use Vue Options API** — all components use `<script setup lang="ts">`
- **Never call the API with raw `fetch`** — use `useData()` (data) or `useStorage()` (uploads). Never import
  `frontend/src/api/client.ts` / `storage.ts` elsewhere (unit test enforces it): ONE error handler for all data in
  and out (toast: admins on prod, everybody on dev; Sentry: prod only)
- **Backend `catch` blocks** call `Telemetry.reportError()` (CloudWatch always, Sentry on prod) — never a bare
  `printStackTrace` / `console.error`. A refused request is logged with `Telemetry.logDenied`, not reported
- **Never use `ability.update([])`** — always use `ability.update(defineAbilityFor([], '').rules)` for unauthenticated
  state
- **Never deploy or change AWS** — no `cdk deploy`, no `cdk import`, no `scripts/migrate-data.mjs --execute`; the
  user runs these (see `docs/migration/cutover.md`)
- **Never add Amplify backend code** — `amplify/` is gone; `aws-amplify` is only for Cognito auth in the frontend
- **Model changes start at the records** — `backend/core/.../model/dto/<Model>.java` + `<Model>Input.java` define
  fields, types and `@Schema(required = true)`; rules go in `Models.java`, routes in a `<Model>Endpoint`
  (`backend/api/.../models/`), the table in `infra/.../constructs/Data.java` (`TABLES`) and, for private reads,
  `backend/api-routes.json`. Then `just backend && just api-types` — never hand-edit `openapi.d.ts`
- **Infra is L3 constructs** — the stack only composes `infra/.../constructs/*`; Lambdas are `JavaFunction`
  (extends `Function`); wire domains through construct methods (`grant*`, getters), never by reaching inside
- **Never hand-regenerate `package-lock.json`** (no `rm` + `npm install`) — after changing dependencies run
  `just fix-lockfile` (`just fix-lockfile frontend` for the app); `just check-lockfile` = what CI's `npm ci` checks. The
  `.githooks/pre-commit` hook enforces it
- **Prefer `just` recipes** for repo checks/tasks when available — use `just check` before calling work done
- **Vuetify 4 layout**: use `v-container` / `v-row` / `v-col` with breakpoint props — no Vuetify 2/3 props
- **Always extract UI into components** — any block >~20 lines or used more than once must be a component
- **Components accept raw entities** — never pass pre-derived/computed data as props; let the component compute what it
  needs
- **Frontend config comes from `config.json`** — written by the CDK deploy, read by `frontend/src/config/backend.ts`;
  `VITE_*` in `frontend/.env.local` only for local dev. Never hardcode pool ids or URLs

Bullets over paragraphs. No explanations unless asked.

Terse like caveman. Technical substance exact. Only fluff die. Drop: articles, filler (just/really/basically),
pleasantries, hedging. Fragments OK. Short synonyms. Code unchanged. Pattern: [thing] [action] [reason]. [next step].
ACTIVE EVERY RESPONSE. No revert after many turns. No filler drift. Code/commits/PRs: normal. Off: "stop caveman" / "
normal mode".