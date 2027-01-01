# CLAUDE.md

This project was originally set up for GitHub Copilot (`.github/copilot-instructions.md`,
`.github/instructions/*.instructions.md`, `.github/agents/*.md`, `.github/skills/*`). The content below mirrors
that setup for Claude Code. If you update one side, update the other — see [Keeping this in sync](#keeping-this-in-sync).

## Stack

- **Frontend**: Vue 3 (Composition API, `<script setup lang="ts">`) + Vuetify 4 + Tailwind CSS 4
- **Backend**: AWS Amplify Gen 2 (code-first TypeScript, defined in `amplify/`)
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
npm run test:unit   # Vitest: permission policy (CASL) + backend schema auth rules (no browser, no AWS)
npm run test:e2e:mock # Playwright on a static mock-mode build (no dev server); E2E_PORT=<n> for a private port
just e2e            # e2e while developing: only specs touching your changes (or name them: `just e2e mock-navigation`)
just e2e-all        # full e2e suite: ONCE at the end of a change, in the background
npx ampx sandbox   # Deploy backend sandbox (separate terminal) (Don't ever run this)
just check-amplify # Type-check amplify/ backend only
just test-search   # Search Lambda (Python + tantivy) pytest; CI runs it only when amplify/modules/generic/search/ changes
just check         # Type-check frontend + backend
just migration-new <name> # New data migration; `just migrate-status` / `just migrate [--dry-run]` for your sandbox
```

## Rules

- **Production is live, old data is migrated** — app code only knows the current data shape: no legacy/"existing rows" handling
  or compatibility clauses. A change to the shape or meaning of stored data ships with a data migration in the same change
  (`just migration-new <name>`, rules and deploy order: `amplify/modules/generic/migrations/README.md`). Never edit an applied one.
- **Never assume, always ask** — ambiguous request, unrequested side effect (files, DNS, infra), or request that
  conflicts with a constraint: stop, explain, offer options. Assume only when the user says to assume.
- **NEVER commit** — user commits manually. No `git add`, no `git commit`, no `git push`. Ever. Only exception: the
  `rest-sync` agent commits (never pushes) on the Quarkus/CDK rewrite branch, inside its worktree.
- **Keep the rewrite branch in sync** — `main` still runs on Amplify; a Quarkus + Java CDK rewrite lives on a separate
  branch (name: `REST_BRANCH` in `.claude/hooks/rest-sync.mjs`). Any change to `amplify/`, Amplify data calls
  (`client.models|queries|mutations`, `aws-amplify/data|storage`) or the e2e mock must also be ported there. Once it is
  committed on main, run the `rest-sync` agent; `just rest-sync-status` shows what is pending. A Stop hook reminds
  Claude when a turn touched such files.
- **DynamoDB tables are never replaced or deleted** — BEFORE writing code that touches a table's keys, a model's
  `secondaryIndexes` (add/rename/remove), a model name or a table name: STOP and ask via `ask_user`. A deploy can replace
  the table and its rows are gone (happened once: adding `bySlug` indexes recreated Store/Tip/NewsItem empty). Every table
  has deletion protection + RETAIN (`backend.ts` loop, `tests/unit/table-protection.test.ts`): a replacement must FAIL the
  deploy. Never remove the protection, never use `RemovalPolicy.DESTROY`. The user must approve any such change and says
  how the data is handled; for a data-bearing table, back it up first.
- **Always use `git mv`** when moving or renaming files — never delete + recreate
- **E2E speed** — run `just e2e` (targeted) while developing, `just e2e-all` once at the end in the background; never
  the full suite after every edit (see `tests/e2e/README.md`)
- **Never use Vue Options API** — all components use `<script setup lang="ts">`
- **Never call `generateClient()` directly** — use `useData()` composable instead; file storage goes through `useStorage()`.
  Never import `aws-amplify/data` or `aws-amplify/storage` elsewhere (unit test enforces it): ONE error handler for all data
  in and out (toast: admins on prod, everybody on dev/sandbox; Sentry: prod only)
- **Lambda `catch` blocks** call `reportError()` from `amplify/modules/generic/shared/sentry.ts` (CloudWatch always, Sentry on prod) — never a bare `console.error`
- **Never use `ability.update([])`** — always use `ability.update(defineAbilityFor([], '').rules)` for unauthenticated
  state
- **Never use Amplify CLI v1** commands (`amplify push`, `amplify add`, `aws-exports.js`) — Gen 2 is code-first only
- **Never use `npx amplify sandbox`** — the correct command is `npx ampx sandbox`
- **Prefer `just` recipes** for repo checks/tasks when available — use `just check-amplify` for backend type-checks
- **Never hand-regenerate `package-lock.json`** (no `rm` + `npm install`) — after changing dependencies run
  `just fix-lockfile`; `just check-lockfile` = what CI's `npm ci` checks. A PostToolUse hook and the `.githooks/pre-commit`
  hook enforce it
- **Vuetify 4 layout**: use `v-container` / `v-row` / `v-col` with breakpoint props — no Vuetify 2/3 props
- **Always unsubscribe** from `observeQuery()` subscriptions in `onBeforeUnmount`
- **Don't reword comments** — only edit a comment when it is factually wrong after your change
- **Always extract UI into components** — any block >~20 lines or used more than once must be a component
- **Components accept raw entities** — never pass pre-derived/computed data as props; let the component compute what it
  needs
- **`amplify_outputs.json` is gitignored** — generated by `npx ampx sandbox`, never committed

Bullets over paragraphs. No explanations unless asked.

## Path-specific instructions

Claude Code doesn't scope instructions by glob the way Copilot's `applyTo` frontmatter does — instead this repo uses
nested `CLAUDE.md` files that Claude Code picks up automatically when working in that subtree:

- [amplify/CLAUDE.md](amplify/CLAUDE.md) — backend architecture (mirrors `.github/instructions/backend.instructions.md`)
- [src/CLAUDE.md](src/CLAUDE.md) — frontend architecture + design system (mirrors `frontend.instructions.md` and
  `design.instructions.md`)

## Subagents

Custom subagents live in [.claude/agents/](.claude/agents/), converted from `.github/agents/`:

- **cleanup-specialist** — removes dead code/duplication, improves maintainability
- **design-planner** — grills you to produce an accessible UI plan (no code output)
- **ux-specialist** — audits live app flows via the browser tool for navigation/a11y friction (no code output)
- **e2e-test-writer** — writes Playwright specs against the mock backend for one feature area; tests only, never edits app code (rules: `tests/e2e/README.md`)
- **rest-sync** — merges new main commits into the Quarkus/CDK rewrite branch and ports Amplify-specific changes

## Skills

Project skills live in [.claude/skills/](.claude/skills/), symlinked from `.github/skills/` so both tools read the
same source of truth: `vue`, `vue-data`, `vue-a11y`, `vue-forms`, `vue-performance`, `vue-clean-components`, `design`,
`grill-me`.

## Keeping this in sync

- General rules/stack/commands: edit both this file and `.github/copilot-instructions.md`.
- Path-scoped instructions (`amplify/CLAUDE.md`, `src/CLAUDE.md`): these `@`-import the `.github/instructions/*.md`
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
