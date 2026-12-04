# CLAUDE.md

This project was originally set up for GitHub Copilot (`.github/copilot-instructions.md`,
`.github/instructions/*.instructions.md`, `.github/agents/*.md`, `.github/skills/*`). The content below mirrors
that setup for Claude Code. If you update one side, update the other — see [Keeping this in sync](#keeping-this-in-sync).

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
- **NEVER commit** — user commits manually. No `git add`, no `git commit`, no `git push`. Ever. Only exception: the
  `rest-sync` agent commits (never pushes) on the Quarkus/CDK rewrite branch, inside its worktree.
- **Keep the rewrite branch in sync** — `main` still runs on Amplify; a Quarkus + Java CDK rewrite lives on a separate
  branch (name: `REST_BRANCH` in `.claude/hooks/rest-sync.mjs`). Any change to `amplify/`, Amplify data calls
  (`client.models|queries|mutations`, `aws-amplify/data|storage`) or the e2e mock must also be ported there. Once it is
  committed on main, run the `rest-sync` agent; `just rest-sync-status` shows what is pending. A Stop hook reminds
  Claude when a turn touched such files.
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
- **e2e-test-writer** — writes Playwright specs against the mock backend for one feature area; tests only, never edits app code (rules: `frontend/tests/e2e/README.md`)
- **rest-sync** — merges new main commits into the Quarkus/CDK rewrite branch and ports Amplify-specific changes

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
- For any AWS task or question — building, configuring, migrating, debugging,
  or operating a service, writing SDK code, authoring CDK/CloudFormation, or
  answering how a service works — first call `aws___search_documentation` with
  topic `agent_skills` and load the matching skill with `aws___retrieve_skill`.
  Do this even when you believe you know the answer: skills carry current
  service behavior that your training may not. Prefer the skill's guidance over
  general knowledge. Skip it only for work that does not involve AWS.
- When uncertain about specific AWS details (API parameters, permissions,
  limits, error codes), verify against documentation rather than guessing.
  State uncertainty explicitly if you cannot confirm.
- Before reporting a count, a total, or that something does not exist, read
  every page of the results and search every Region and scope where it could
  be. If you could not, say the result is partial and name what you checked.
- To say what a system currently does, read what the runtime uses: the
  completed deployment, the alias or version that is invoked, the template the
  stack is running. A newer stored version, a draft, or a description field is
  not evidence of live behavior.
- Present a cause as confirmed only if data, configuration, or logs you read
  show it. Label anything else as unverified, and say what you would check
  next.
- Before you interpret the records that show a failure, such as error log
  lines, failed executions, or table items, read one of them whole, with
  every field. Don't truncate messages or select fields in your own code
  until you have.
- When an error says a value was undefined, null, empty, or missing, find
  the input, query result, or item that supplied that value. If the account
  shows why it was empty, such as no item matching the key, read that
  before you call the cause unverified.
- When a field in a record you read explains the result, such as an error
  counter, an empty array, a null, or a state value, name the field and its
  exact value in the answer, and say which record it came from.
- When the user asks a specific question or names a suspected cause, confirm
  or rule out each cause they raised, and do not offer alternatives your evidence
  does not support.
- When creating infrastructure, prefer infrastructure-as-code (AWS CDK or
  CloudFormation) over direct CLI commands.
- When working with infrastructure, follow AWS Well-Architected Framework
  principles.
- Do not use em dashes in AWS resource names or descriptions. Use
  hyphens instead.

### Before you conclude

- Before deciding the AWS account can't hold what the request asks for,
  look. List the places it could live, such as S3 buckets, databases, and
  log groups, and read what is there.
- Don't conclude that records are missing from metadata, such as a
  creation date or a stored-bytes count, or from one query that failed or
  came back empty. Read the records another way, across the full time
  range, before reporting them absent.
- A tool's own error is evidence. If a call the answer depends on fails
  with expired or missing credentials or AccessDenied, report that error
  and what it blocks, and don't overrule it with another check. Searching
  other Regions is for finding resources, not for retrying an auth error.
  Retry throttling with backoff before you report it.

### Secret Safety

- MUST load the `aws-secrets-manager` skill first for any secret,
  credential, API key, token, or password task. MUST NOT call
  `secretsmanager get-secret-value` or `batch-get-secret-value`, and MUST
  NOT hit the Secrets Manager Agent daemon directly. MUST use
  `{{resolve:secretsmanager:secret-id:SecretString:json-key}}` with
  `asm-exec` so the secret resolves at runtime without entering context.
<!-- END AWS Agent Toolkit rules -->
