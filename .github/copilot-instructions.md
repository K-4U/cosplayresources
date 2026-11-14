# Copilot Instructions

## Stack

- **Frontend**: Vue 3 (Composition API, `<script setup lang="ts">`) + Vuetify 4 + Tailwind CSS 4
- **Backend**: Quarkus (Java 21, Maven) on AWS Lambda in `backend/` — REST API behind an API Gateway HTTP API with a
  Cognito JWT authorizer, plus named Lambda handlers for Cognito triggers, the cleanup job and screenshots
- **Infrastructure**: AWS CDK in Java, in `infra/` (Cognito, DynamoDB, S3 + CloudFront, API Gateway, Lambda)
- **Auth (frontend)**: `aws-amplify` library for Cognito sign-in flows only — data and storage use the REST client in
  `src/api/`
- **State**: Pinia stores in `src/stores/`
- **Routing**: `unplugin-vue-router` (file-based routing from `src/views/` and `src/modules/*/views/`)
- **i18n**: `vue-i18n` with locale files in `src/locales/`
- **Permissions**: CASL (`@casl/ability`, `@casl/vue`)
- Package manager: **npm only** (`preinstall` enforces this via `only-allow`)

## Commands

```bash
npm install        # Install dependencies
npm run dev        # Start Vite dev server (Don't ever run this)
npm run build      # Type-check + build (vue-tsc -b && vite build)
just backend       # Build Lambda packages + run backend tests (mvn verify)
just api-types     # Regenerate src/api/openapi.d.ts from the backend OpenAPI document
just synth         # cdk synth (local only)
just check         # Backend tests + frontend type-check + cdk synth
cdk deploy         # Deploy infrastructure (Don't ever run this)
```

## Rules

- **NEVER commit** — user commits manually. No exceptions. No `git add`, no `git commit`, no `git push`. Ever.
- **Always use `git mv`** when moving or renaming files — never delete + recreate
- **Never use Vue Options API** — all components use `<script setup lang="ts">`
- **Never call the API with raw `fetch`** — use `useData()` (data) or `src/api/storage.ts` (uploads)
- **Never use `ability.update([])`** — always use `ability.update(defineAbilityFor([], '').rules)` for unauthenticated
  state
- **Never deploy or change AWS** — no `cdk deploy`, no `cdk import`, no `scripts/migrate-data.mjs --execute`; the
  user runs these (see `docs/migration/cutover.md`)
- **Never add Amplify backend code** — `amplify/` is gone; `aws-amplify` is only for Cognito auth in the frontend
- **Model changes touch three places** — `backend/core/.../model/Models.java`, `infra/.../constructs/Data.java`
  (`TABLES`) and, for public/private reads, `backend/api-routes.json`; then `just backend && just api-types`
- **Infra is L3 constructs** — the stack only composes `infra/.../constructs/*`; Lambdas are `JavaFunction`
  (extends `Function`); wire domains through construct methods (`grant*`, getters), never by reaching inside
- **Prefer `just` recipes** for repo checks/tasks when available — use `just check` before calling work done
- **Vuetify 4 layout**: use `v-container` / `v-row` / `v-col` with breakpoint props — no Vuetify 2/3 props
- **Always extract UI into components** — any block >~20 lines or used more than once must be a component
- **Components accept raw entities** — never pass pre-derived/computed data as props; let the component compute what it
  needs
- **Frontend config comes from CDK outputs** — `VITE_*` values in `.env.local`; never hardcode pool ids or URLs

Bullets over paragraphs. No explanations unless asked.

Terse like caveman. Technical substance exact. Only fluff die. Drop: articles, filler (just/really/basically),
pleasantries, hedging. Fragments OK. Short synonyms. Code unchanged. Pattern: [thing] [action] [reason]. [next step].
ACTIVE EVERY RESPONSE. No revert after many turns. No filler drift. Code/commits/PRs: normal. Off: "stop caveman" / "
normal mode".