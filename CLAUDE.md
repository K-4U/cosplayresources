# CLAUDE.md

This project was originally set up for GitHub Copilot (`.github/copilot-instructions.md`,
`.github/instructions/*.instructions.md`, `.github/agents/*.md`, `.github/skills/*`). The content below mirrors
that setup for Claude Code. If you update one side, update the other — see [Keeping this in sync](#keeping-this-in-sync).

## Stack

- **Frontend**: Vue 3 (Composition API, `<script setup lang="ts">`) + Vuetify 4 + Tailwind CSS 4, in `frontend/`
- **Backend**: Quarkus (Java 21, Maven) on AWS Lambda in `backend/` — REST API behind an API Gateway HTTP API with a
  Cognito JWT authorizer, plus named Lambda handlers for Cognito triggers, the cleanup job and screenshots
- **Infrastructure**: AWS CDK in Java, in `infra/` (Cognito, DynamoDB, S3 + CloudFront, API Gateway, Lambda)
- **Auth (frontend)**: `aws-amplify` library for Cognito sign-in flows only — data and storage use the REST client in
  `frontend/src/api/`
- **State**: Pinia stores in `frontend/src/stores/`
- **Routing**: `unplugin-vue-router` (file-based routing from `frontend/src/views/` and `frontend/src/modules/*/views/`)
- **i18n**: `vue-i18n` with locale files in `frontend/src/locales/`
- **Permissions**: CASL (`@casl/ability`, `@casl/vue`)
- Package manager: **npm only** (`preinstall` enforces this via `only-allow`). The app is the `frontend/` package;
  the root `package.json` only holds tooling (CDK CLI, data migration, Chromium layer download)
- Build: root `pom.xml` aggregates `backend/` (Quarkus) and `infra/` (CDK); the CDK deploy builds and ships
  backend, frontend and infrastructure together

## Commands

```bash
npm install                   # Root tooling: CDK CLI, migration script, Chromium layer download
cd frontend && npm install    # Frontend dependencies
cd frontend && npm run dev    # Start Vite dev server (Don't ever run this)
cd frontend && npm run build  # Type-check + build (vue-tsc -b && vite build)
./mvnw verify                 # Build + test backend and infra (root Maven aggregator)
just api-types                # Regenerate frontend/src/api/openapi.d.ts from the Quarkus OpenAPI document
just synth                    # cdk synth; also builds the backend zips and the frontend (local only)
just check                    # Maven verify + frontend type-check
cdk deploy                    # Build + deploy infra, backend and frontend together (Don't ever run this)
```

## Rules

- **NEVER commit** — user commits manually. No exceptions. No `git add`, no `git commit`, no `git push`. Ever.
- **Always use `git mv`** when moving or renaming files — never delete + recreate
- **Never use Vue Options API** — all components use `<script setup lang="ts">`
- **Never call the API with raw `fetch`** — use `useData()` (data) or `frontend/src/api/storage.ts` (uploads)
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
- **Prefer `just` recipes** for repo checks/tasks when available — use `just check` before calling work done
- **Vuetify 4 layout**: use `v-container` / `v-row` / `v-col` with breakpoint props — no Vuetify 2/3 props
- **Always extract UI into components** — any block >~20 lines or used more than once must be a component
- **Components accept raw entities** — never pass pre-derived/computed data as props; let the component compute what it
  needs
- **Frontend config comes from `config.json`** — written by the CDK deploy, read by `frontend/src/config/backend.ts`;
  `VITE_*` in `frontend/.env.local` only for local dev. Never hardcode pool ids or URLs

Bullets over paragraphs. No explanations unless asked.

## Path-specific instructions

Claude Code doesn't scope instructions by glob the way Copilot's `applyTo` frontmatter does — instead this repo uses
nested `CLAUDE.md` files that Claude Code picks up automatically when working in that subtree:

- [backend/CLAUDE.md](backend/CLAUDE.md) and [infra/CLAUDE.md](infra/CLAUDE.md) — backend + infrastructure
  architecture (both import `.github/instructions/backend.instructions.md`)
- [frontend/src/CLAUDE.md](frontend/src/CLAUDE.md) — frontend architecture + design system (mirrors `frontend.instructions.md` and
  `design.instructions.md`)

## Subagents

Custom subagents live in [.claude/agents/](.claude/agents/), converted from `.github/agents/`:

- **cleanup-specialist** — removes dead code/duplication, improves maintainability
- **design-planner** — grills you to produce an accessible UI plan (no code output)
- **ux-specialist** — audits live app flows via the browser tool for navigation/a11y friction (no code output)

## Skills

Project skills live in [.claude/skills/](.claude/skills/), symlinked from `.github/skills/` so both tools read the
same source of truth: `vue`, `vue-data`, `vue-a11y`, `vue-forms`, `vue-performance`, `vue-clean-components`, `design`,
`grill-me`.

## Keeping this in sync

- General rules/stack/commands: edit both this file and `.github/copilot-instructions.md`.
- Path-scoped instructions (`backend/CLAUDE.md`, `infra/CLAUDE.md`, `frontend/src/CLAUDE.md`): these `@`-import the `.github/instructions/*.md`
  files directly, so there's nothing to duplicate — edit the `.github/instructions/` files and both tools pick it up.
- Skills: `.claude/skills/*` are symlinks into `.github/skills/*` — edit the `.github/skills/` copy only.
- Agents: `.claude/agents/*.md` are separate files (Claude Code's `tools:` frontmatter uses different tool names than
  Copilot's) — if you change an agent's behavior, update both `.github/agents/<name>.md` and `.claude/agents/<name>.md`.

<!-- BEGIN AWS Agent Toolkit rules -->
## AWS Guidance

- Where these AWS rules conflict with the project's own instructions, the
  project's instructions take precedence.
- Prefer the AWS MCP Server for AWS interactions — it provides sandboxed
  execution, observability, and audit logging. If unavailable, use the
  AWS CLI directly.
- Before starting a task, check whether a relevant AWS skill is available.
  Load the skill with `retrieve_skill` and prefer its guidance over
  general knowledge.
- When uncertain about specific AWS details (API parameters, permissions,
  limits, error codes), verify against documentation rather than guessing.
  State uncertainty explicitly if you cannot confirm.
- When creating infrastructure, prefer infrastructure-as-code (AWS CDK or
  CloudFormation) over direct CLI commands.
- When working with infrastructure, follow AWS Well-Architected Framework
  principles.
- Do not use em dashes in AWS resource names or descriptions. Use
  hyphens instead.

## Secret Safety

- MUST load the `aws-secrets-manager` skill first for any secret,
  credential, API key, token, or password task. MUST NOT call
  `secretsmanager get-secret-value` or `batch-get-secret-value`, and MUST
  NOT hit the Secrets Manager Agent daemon directly. MUST use
  `{{resolve:secretsmanager:secret-id:SecretString:json-key}}` with
  `asm-exec` so the secret resolves at runtime without entering context.
<!-- END AWS Agent Toolkit rules -->
