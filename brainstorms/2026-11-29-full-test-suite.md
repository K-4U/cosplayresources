# Full test suite: Brainstorm / Discovery Notes
Date: 2026-11-29 · Goal: Scope a full test suite (sign-up, sign-in, account linking, tips/stores/news, comments, and above all "you must be signed in / permitted") that runs in CI against mock data only, and decide whether a test-writing agent is warranted.

## Summary / key decisions
- Existing mock e2e suite: 246 passing; runs on a static mock-mode build via `vite preview` (port 4175), no dev server, no real backend.
- Coverage today: featured module ~97 tests; admin route guards thorough; auth/sign-up/account-linking/CRUD thin (see audit below).
- Backend authorization lives in `amplify/data/resource.ts` and is NOT exercised by mock e2e -> covered by a static schema-auth test (Q1).
- **Proof level:** mock e2e for UI guards + static schema-auth test + frontend-vs-backend consistency check. No AWS / real data.
- **Scope (first pass):** auth + account linking; content CRUD + ownership (tips, stores, news incl. its admin forms, comments, votes, favourites); profile + preferences. NOT: admin pages (tags, materials, users, audit log).
- **Structure:** table-driven permission matrix spec (route x action x persona) + feature specs. Policy confirmed (Q5): Guest read/sign-up; User create tips/stores/comments, edit/delete own; Moderator any tips/stores/news/featured + any comment/profile; Admin all.
- **Tooling:** add Vitest; `E2E_PORT` for parallel runs; minimal documented mock changes (MOCK_CHANGES note for rest-sync); stub Turnstile network.
- **Execution:** foundation by Claude first, then `e2e-test-writer` agent (both `.claude/agents` and `.github/agents`), one run per area in its own worktree/port.
- **CI:** Playwright sharded across matrix jobs + a single gate job as the required check; Vitest job; add `test:lambda`; Chromium full + WebKit iPhone `@smoke` subset.
- **Bugs found:** never touch app code; `test.fixme` + list for the user.

## Audit snapshot (before this session's work)
- Auth: invalid login, redirect-after-login, forgot-password request, social-redirect-failure, non-prod badge, logout.
- Sign-up wizard: only "page renders".
- Account linking: 1 test (verify picker on /complete-profile).
- Tips/stores: guest/non-admin route guards, admin can create + other user cannot edit.
- Comments: create + edit own.
- Missing: sign-up flow, email verification, password reset completion, complete-profile wizard, actual link-account, edit/delete by owner vs others, vote/favourite as guest, comment delete/moderation, news admin CRUD, admin tags/materials/audit-log/users, preferences persistence, per-action permission matrix.

## Q&A log
### Q1: Level of proof for "you must be signed in"
- Asked: UI guards only vs UI guards + static schema auth-rule test vs also real-backend integration tests.
- Captured: **UI guards + schema auth rules.** Mock e2e covers every guard/permission in the UI; PLUS a fast static test that reads `amplify/data/resource.ts` and asserts per model/operation auth (no public writes, create = authenticated, update/delete = owner/Moderator/Admin, etc.). No AWS, no real data, runs in CI.
- Implication: need a way to load/inspect the schema statically (check how `a.schema` exposes rules, or parse the source) and a unit-test runner (none today besides node scripts; `amplify/functions/*/*.test.ts` exist, runner TBD).
- Flags: none
- Found while exploring: `npm run test:lambda` (scripts/test-lambda.mjs, esbuild + built-in `node --test`) already runs `amplify/**/*.test.ts` (featured-cleanup, resize-featured-image). It is NOT in the CI workflow yet. A schema-auth test can live at `amplify/data/*.test.ts` and reuse this runner, no new test dependency.

### Q2: Scope of first full pass
- Asked: which areas (auth+linking / content CRUD+ownership / admin pages / profile+preferences).
- Captured: **IN:** (1) Auth + account linking (sign-up wizard, verification, sign-in/out, forgot/reset/change password, social -> complete-profile, existing-account verify picker, actual linking, failure paths). (2) Content CRUD + ownership (tips, stores, news, comments; owner/other/moderator/admin/guest; guest prompts; votes, favourites, recommend). (3) Profile + preferences (edit profile, avatar, social links, theme/language/nav-layout persistence, linked-accounts, password change).
- **NOT in first pass: Admin pages** (tags, materials, tip-tags, store tags, news admin, users admin, audit log). Existing admin ROUTE guards stay as-is. Note: news CRUD is admin-side in this app (`src/modules/news/admin`), so "news" in scope = what's reachable under content CRUD; confirm in a later question whether news admin forms count.
- Flags: clarify news admin boundary.

### Q3: Organisation of permission tests
- Asked: one table-driven matrix spec + feature specs vs only inside feature specs.
- Captured: **Matrix spec + feature specs.** One table-driven permissions spec: every route AND every action x every persona (guest, user, other user, moderator, admin) with the expected outcome, so the whole policy reads in one place. Feature specs cover happy-path flows. The static schema-auth test (Q1) is the backend twin of this matrix.
- Flags: none

### Q4: Runner for non-browser tests
- Asked: Vitest vs stay on `node --test` (scripts/test-lambda.mjs).
- Captured: **Add Vitest** (one new devDependency; reuses Vite config so `@/` aliases and .vue imports work). Targets: CASL ability matrix per group (`defineAbilityFor` + module `groupActions`), backend schema auth rules (`amplify/data/resource.ts`), frontend-vs-backend consistency check, zod validation schemas, existing `amplify/**/*.test.ts`. May later replace `test:lambda`.
- Flags: Adding a dependency = a lockfile change, so the user commits it (never commit rule). Decide whether existing `node --test` Lambda tests migrate to Vitest or keep both.

### Q5: Intended permission policy (what the tests enforce)
- Asked: confirm the policy derived from each module's `groupActions` is the INTENDED one.
- Captured: **Confirmed as-is.** Guest: read all, can sign up. User (signed in, no group): create tips/stores/comments; edit/delete only OWN tips/stores/comments/profile; cannot create news. Moderator: create/edit/delete ANY tips, stores, news, featured; edit/delete ANY comment/profile; reaches /admin hub for Featured only. Admin: `manage all`. Deviation in code OR schema = failing test.
- Source of truth in code: `src/modules/*/index.ts` `groupActions` -> `src/plugins/ability.ts defineAbilityFor`.
- Flags: votes/favourites/recommend have no groupActions entry (not modelled in CASL); policy for them (signed-in only?) still to confirm.

### Q6: Test-writing agent
- Asked: no agent / agent sequential / foundation first then agent (parallel in worktrees).
- Captured: **Foundation first, then agent.** Step 1 (Claude, directly): Vitest; ability-matrix + schema-auth tests (+ frontend-vs-backend consistency); `E2E_PORT` support in playwright.config so parallel runs don't collide (port + dist outDir derived from it); extend mock/helpers (signup, verification, linking, ownership personas). Step 2: project agent `e2e-test-writer` (in `.claude/agents` AND mirrored in `.github/agents` per CLAUDE.md sync rule) encoding conventions (personas, selector rules, mock-only, no dev server, run before reporting); then one agent run per area, each in its own worktree on its own port.
- Flags: none

### Q7: Mock extensions vs the Quarkus rewrite branch
- Asked: minimal+documented vs extend freely (rest-sync must port every mock change).
- Captured: **Minimal + documented.** Specs drive the app only through the UI + existing `window.__E2E_MOCK__` API. Mock extensions are small, centralised, and listed in a `MOCK_CHANGES` note for the rest-sync agent. Specs should run unchanged on the rewrite branch.
- Known mock facts: verification code in the mock is `123456`; Turnstile widget needs a network script (challenges.cloudflare.com) -> must be stubbed with `page.route` so tests never touch the network.
- Flags: none

### Q8: CI speed
- Asked: shard across parallel jobs vs single job with more workers vs keep one worker.
- Captured: **Shard across parallel GitHub matrix jobs** (e.g. 4 shards; each builds once, runs a quarter). Target wall-clock ~4-5 min. Required status checks must then be the shard-aggregating job name (add a final `e2e` gate job that needs all shards, so branch protection has one stable check name).
- Flags: none

### Q9: Browsers
- Asked: Chromium only / Chromium + WebKit mobile smoke / 3 engines.
- Captured: **Chromium full suite + a tagged `@smoke` subset on iPhone-sized WebKit** (sign-in, sign-up, add tip, permission-matrix basics).
- Flags: WebKit needs `npx playwright install --with-deps webkit` in CI.

### Q10: What to do when tests expose real app bugs
- Asked: fix small ones + list rest / always fix / never touch app code.
- Captured: **Never touch app code.** Tests only. Every bug found becomes a test written to the INTENDED policy, marked `test.fixme('<reason>')`, and listed for the user to decide.
- Interpretation to confirm: `src/testing/e2e-mock/**` counts as test infrastructure (allowed, per Q7); `src/**` components are off limits, including adding `data-testid`s. If something can't be selected accessibly (role/label/text), flag it instead of editing the component. (Earlier today I added 3 `data-testid`s + the dots-chip overflow fix to featured components; those stay.)
- Flags: confirm the data-testid interpretation.

- Found (backend): Vote = owner (+public read); TipFavourite/StoreFavourite = owner + Admin only (no public read); StoreTag/TipTag = any authenticated may create, only Admin edits/deletes; Profile/UserSettings owner + Admin; AuditLog Admin only. Working assumption for tests: votes/favourites need sign-in and are per-owner (will be confirmed by the schema test).

- Found: the mock (src/testing/e2e-mock/auth.ts) already implements signUp, confirmSignUp, autoSignIn, resetPassword, confirmResetPassword, updatePassword, signInWithRedirect(+failure). Sign-up/reset flows are testable without mock changes (maybe small ones for Turnstile / verification code).

## Open flags (pending input)
- News boundary: working assumption = news create/edit/delete forms ARE in scope under content CRUD (moderators have create/update/delete on News), while other admin pages (tags, materials, users, audit log) are out. -> user to object if wrong
- Confirm: `data-testid`s in `src/**` components are off limits too (Q10 interpretation). -> user
- Votes/favourites/recommend: assumed signed-in + per-owner; the schema test will confirm. -> verify
- Suggested sequencing: foundation (Vitest + schema/ability tests, E2E_PORT, helpers, Turnstile stub) -> agent definition -> per-area agent runs (auth+linking, content CRUD+ownership, profile+preferences) -> permission matrix spec -> CI (shards, gate job, vitest, test:lambda, WebKit smoke) -> branch-protection setup. Adding Vitest changes package.json/lockfile: user commits (never-commit rule).

## Progress: foundation built (2026-11-29)
- Done: `E2E_PORT` + per-port build dir; Vitest 4 (`npm run test:unit`, 578 pass + 4 expected-fail); `tests/unit/{ability,schema-auth,schema-auth-parser,policy-consistency}.test.ts` + `helpers/schemaAuth.ts` (TS-AST reader of amplify/data/resource.ts, no import, no app-code change); `tests/e2e/helpers/externalServices.ts` (Turnstile + HIBP stubs, applied by the mock-mode fixture); `tests/e2e/{README,KNOWN_ISSUES,MOCK_CHANGES}.md`; `e2e-test-writer` agent (.claude + .github) + CLAUDE.md/copilot-instructions updated; opt-in iPhone WebKit `@smoke` project (E2E_WEBKIT=1, 5 tagged tests, verified locally); CI: typecheck, unit (+test:lambda), 4 e2e shards, webkit smoke, `E2E gate`.
- Findings parked in KNOWN_ISSUES.md: Moderator cannot edit/delete Profile on the backend (UI + policy say they can); UserSettings publicly readable; listGroupMembers public; checkAvailability enumerates users.
- Findings not yet decided: e2e suite loads icons (iconify), fonts (Google), markdown-editor assets (unpkg/cloudfront) from public CDNs. Not data, but a CI flake risk; stubbing fonts would change layout measurements.
- Lockfile: npm 10.8 drops 4 bundled @opentelemetry/core entries that `npm ci` needs; they were restored by hand. A future `npm install` on npm 10.8 may drop them again.
- Next: per-area agent runs (auth+linking, content CRUD+ownership, profile+preferences), then the route/action x persona permission matrix spec. Worktrees branch from HEAD, so the foundation must be committed first (never-commit rule: user commits).

## Re-scope (2026-11-29, after foundation): what are we actually protecting?
### Q11: The real goal (user, verbatim intent)
- Captured: User does NOT want the layout to change unnoticed and wants bugs detected early, especially because agents and Dependabot will change things. "The _core_ functionality should always exist, because I cannot test everything myself." Worried we are "just checking if one header exists and calling the test successful". Wants to know "if we're testing the right UX". This is why the agent was requested.
- Admission: Claude scoped by code areas + permission rules and never asked what must be protected. Evidence: of 150 existing e2e tests 97 are the featured module (deep, ~5.4 expects/test); the other 53 average ~3 expects and mostly assert "page opens, heading visible".
- Action: run a mutation experiment (inject 11 realistic regressions into a scratch copy, see which the suite catches) to measure real detection power; then define core journeys + a layout-protection strategy with the user.

### Q12: Which journeys are core
- Asked: which of browse&read / join&sign-in / contribute / my-account must turn CI red when broken.
- Captured: **CORE = Browse & read, Join & sign in, Contribute.** "My account" (profile, preferences persistence, avatar, linked accounts, change password) is NOT core for this pass (existing shallow tests stay; account-linking basics remain via Join & sign in).
- Standard for core: each journey tested end to end with the OUTCOME verified (e.g. the tip you published appears in the list and on its page with the content you typed), plus the negative twins. Not "page loads".

### Q13: Layout protection
- Asked: structural only / screenshots only / both on core pages.
- Captured: **Both.** Core pages (home, tips list, tip detail, stores list, store detail, news, login, sign-up, add-tip) get (a) screenshot comparison at phone / tablet / desktop widths (visual change = red until approved) and (b) structural invariants (no horizontal overflow, nothing overlaps, controls in correct order, touch targets).
- Implications / work: baselines generated on LINUX (CI job or Playwright Docker image), committed; intended redesign = re-approve; rendering must be deterministic (fonts + icons served locally, animations/carousel/clock frozen, mock dates fixed, masked dynamic regions). The CDN finding (iconify, Google Fonts, unpkg/cloudfront) becomes a prerequisite, not optional.

### Q14: Dependabot bumps of aws-amplify
- Asked: accept the gap (mock replaces the whole aws-amplify lib, so only types/build see a bump) / read-only staging smoke / full real-backend e2e.
- Captured: **Accept it; review those PRs by hand.** CI stays fully mock-based. Action: group the aws-amplify packages into one Dependabot PR and label it so it is obvious it needs a manual sandbox check.

### Q15: Approving intended visual changes
- Asked: GitHub workflow button / local Docker / manual artifact download.
- Captured: **GitHub button that updates baselines.** On a red visual diff CI uploads a before/after/diff report; the user clicks "Run workflow: Update visual baselines" on the PR branch; a Linux job regenerates screenshots and pushes them to that branch (needs `contents: write` on that workflow only, workflow_dispatch only). Baselines always come from the same Linux renderer as CI.
- Flags: bot push does not retrigger CI on that branch by default (GITHUB_TOKEN pushes don't fire workflows) -> need a PAT/App token or tell the user to re-run checks; decide when building it.

### Q16: Definition of "working" for the core journeys
- Asked: confirm the outcome-based definition for BROWSE / JOIN / CONTRIBUTE.
- Captured: **Confirmed, plus: adding AND editing a store explicitly** (full end-to-end: URL step/metadata, tags, materials, price/shipping facts; appears in list + detail + filters + profile; edit changes are visible; other users/guests blocked, moderator allowed). The definition text (BROWSE: lists/search/filters/empty states/detail content incl. comments-for-guests prompt; JOIN: sign-up w/ availability, password rules, breached password, wrong/right code, then sign-in, username-or-email, wrong password, sign-out, forgot-password full cycle, Google new vs existing account, protected-page redirect and return; CONTRIBUTE: add tip (wizard + direct editor) + store, validation errors, appears in list/detail/filters/profile, edit/delete own with visible change, comment add/edit/delete, vote, favourite, negatives for other user/guest, moderator allowed) is the contract for specs and the agent brief.

## Mutation experiment result (2026-11-29): do the existing non-featured specs detect real bugs?
11 injected regressions against the 91 non-featured e2e tests (baseline: 0 red). **Caught 4/11, missed 7/11.**
- CAUGHT: /preferences loses requiresAuth (3 red); Stores removed from nav (1); login submit no-op (61); posting a comment no-op (1).
- MISSED: comment Delete shown to everyone; tip detail loses vote buttons; favouriting a tip no-op; store detail Edit/Delete shown to everyone; LAYOUT main pushed 320px right; LAYOUT cards overlap (negative margin); THEME primary colour terracotta -> blue.
- Reading: route-level and "cannot log in" breakage is caught; feature-level breakage on a page, UI permission leaks, layout and theme are not. Layout 0/2.
- Harness: scratchpad run.py (throwaway); reusable version = scripts/e2e-mutate.mjs. Re-run these 11 as the acceptance test for the new suite (each should flip to CAUGHT).

## Acceptance result after the four journey agents + mock fix (2026-11-29)
Whole non-featured suite (447 tests, baseline 0 red). The 7 bugs the OLD suite missed:
- NOW CAUGHT (6/7): comment delete shown to everyone (5 red), tip detail lost vote buttons (13), favourite no-op (1), store Edit/Delete leak (5), layout main pushed 320px (1), layout cards overlap (1).
- STILL MISSED (1/7): theme colour terracotta -> blue (needs screenshots).
- Layout catches are incidental (1 red test each), not designed layout protection.
- Full suite: 596 passed / 8 skipped / 5 failed before fixing 5 stale tests (they passed only because mock members had no group); those fixed afterwards.
- Mock fix: members get `User` group (state.ts + auth.ts), logged in MOCK_CHANGES.md.

## Decisions + layout work (2026-11-29, evening)
- Q17 (user): unpublished news -> 404; unpublished tips (drafts) -> 404 as well. Q18 (user): non-owner on an edit page -> 403. Q19: start the screenshot/layout work.
- Encoded in `tests/e2e/policy-decisions.spec.ts` (7 strict tests, `test.fixme` until the app follows: KNOWN BUG rows in KNOWN_ISSUES.md). The browse test that asserted the draft redirect now only asserts the draft is not shown.
- Built: `helpers/hermetic.ts` (fixed clock, reduced motion, local mdi icons, empty fonts/unpkg), `fixtures/visual-mode.ts`, `helpers/corePages.ts` (10 pages x 3 widths), `layout.spec.ts` (structural: sideways scroll, off-screen, overlapping controls/cards; 30 tests, normal suite), `visual.spec.ts` (@visual, screenshots, `visual` project behind E2E_VISUAL=1), CI job `e2e-visual` + gate, `.github/workflows/update-visual-baselines.yml` (workflow_dispatch, Linux, commits baselines to the branch). Baselines are NOT committed yet: first CI run fails until the update workflow is run on the branch.
- Acceptance vs injected bugs: layout shift -> structural 10 red, screenshots 30 red; overlapping cards -> structural 9 red (after adding a card check), screenshots 16 red; theme colour -> screenshots 22 red (structural cannot, by design).
- Final state: unit 578 pass + 4 expected-fail; e2e chromium 633 pass / 14 skipped / 0 failed; build ok.
- Open: skeleton cards at the bottom of tips/stores/news lists never disappear in the mock (real app or mock gap?); CDN assets (icons/fonts/unpkg) still hit by functional specs; Dependabot aws-amplify group added; nothing committed.
