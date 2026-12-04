# Remove Left Nav Rail (top-nav only, except mobile): Brainstorm / Discovery Notes
Date: 2026-11-30 · Goal: Delete everything tied to the left-side navigation (rail layout + the `navLayout` preference), keeping only the top app bar on desktop and today's hamburger + overlay drawer on mobile.

## Summary / key decisions (FINAL, after grilling + UX specialist + Impeccable review)
- User's stance: hates the left menu, always has. Desktop = top bar only. Mobile exception (keeps hamburger + temporary drawer). Both advisors independently agreed: top-only is right.
- Prior art: `brainstorms/2026-07-21-nav-layout-toggle.md` introduced the toggle (commit 83636d8); it ended as a permanent preference `settings.navLayout`.
- **Remove the rail and `navLayout` everywhere**: App.vue rail branch, `RailUserMenu` (check `UserMenuItems` still used), settings store, Amplify `UserSettings.navLayout`, Preferences card, signup step, mock state, en/nl locale keys, rail e2e specs/mock users, docs (`CLAUDE.md`/`.github/copilot-instructions.md`, `frontend.instructions.md`, `design.instructions.md`, `PRODUCT.md`, `DESIGN.md`). User deploys the schema change (`npx ampx sandbox`); Claude never runs it. Port to the rewrite branch via `rest-sync` after the user commits.
- **Breakpoint stays at Vuetify default `lg` (1280px)**: below it, hamburger + overlay drawer exactly as today. Verify the bar fits at exactly 1280px (no wrapping).
- **Keep current kraft style + full polish** (no Stitch restyle, no DESIGN.md style merge): active item full opacity + 3px primary underline; inactive via muted colour not opacity; icon + label kept; Admin terracotta with a dashed divider before it; dashed seam after logo; seam before right cluster (theme toggle, user menu / Sign in pill); hover underline at 40% primary; inset focus ring; bar inner width aligned to page content container; sticky bar not covering anchors/sticky editor action bar; skip-to-content link; logo link accessible name when compact "CR"; hamburger `aria-expanded` + focus return; dark-mode contrast check.
- **Out of scope**: Add store pill, real search, "More" overflow menu.
- **Dummy search bar**: inert (no action), visible only in local dev: `VITE_DEV_MODE === 'true' && VITE_E2E_MOCK !== 'true'` (so never in the mock/Playwright build or deployed branches). Defaults assumed (not asked, user may override): placed in the top bar between nav links and the right cluster, `<input type="search">` with an `aria-label`, submit prevented, no results, hidden below 1280px with the rest of the bar.
- **Tests**: update specs, remove rail mock users, regenerate affected visual baselines locally; baselines left uncommitted. User never wants Claude to commit.

## Surface area found (from codebase read)
- `src/App.vue`: rail drawer branch (`drawerRail`, `railToggleLabel`, `RailUserMenu`, collapsed "CR" logo, tooltips), `showNavDrawer`/`showAppBar`/`showRailUserMenu` switching
- `src/stores/settings.ts`: `NavLayout`, `DEFAULT_NAV_LAYOUT`, load/persist/cloud/watch
- `amplify/data/resource.ts`: `UserSettings.navLayout` (backend schema)
- `src/modules/users/views/preferences/index.vue` + `useSignupFlow.ts` + `signup.vue`: navLayout controls/step
- `src/modules/users/components/RailUserMenu.vue` (+ shared `UserMenuItems.vue` comments)
- `src/locales/en.json` / `nl.json`: navLayout* keys, expand/collapseNavigation
- `src/testing/e2e-mock/state.ts`, `tests/e2e/*` (mock-navigation, journey-browse, fixtures, helpers) + visual baselines
- Docs: `.github/instructions/frontend.instructions.md`, `design.instructions.md`, `CLAUDE.md` mirrors, `.github/copilot-instructions.md`
- Rewrite branch (Quarkus/CDK) must be kept in sync via `rest-sync` after commit

## Q&A log
### Q1 — Backend field depth (UserSettings.navLayout)
- Asked: remove everywhere / keep in schema / keep preference
- Captured: UNANSWERED. User interrupted: wants the **ux-specialist agent and Impeccable** to weigh in first on "top or left navbar — which is best?" before committing to removal. Decision on top-vs-left is now pending their input (user's own stated preference is top; this is a sanity check).
- Flags: re-ask Q1 after the UX/Impeccable verdict.

### Advisor 1 — Impeccable-lens design critique (subagent, advisory only)
- Verdict: top-only on desktop, delete the rail. Reasons: content width (filter sidebar already takes 18rem from `lg`), ~5 items don't need a rail, top bar matches kraft brand (DESIGN.md already specs it), removes the "update both layouts" tax, better for guests.
- Top bar fixes suggested when it becomes the only layout: dashed vertical seam after logo instead of `ml-6`; active item full opacity + 3px primary underline (today `border-b-current` equals inactive colour); inactive via `on-surface-muted` not 75% opacity (AA contrast); Admin `text-warning` too low-contrast on cream, separate with dashed divider; consider dropping per-item icons; right cluster = theme toggle + user menu/Sign in pill with seam; hover underline at 40% primary; inset focus ring (tall `h-full` links clip it); align bar content to page max-width; sticky bar + skip-to-content link; check dark-mode contrast.
- Breakpoint: app uses Vuetify default `mobile` (no custom `display` config found in `src/plugins/vuetify.ts`; exact px value UNVERIFIED, advisor guessed ~1145-1280). Advisor suggests handover ~960px; below `lg` shrink wordmark to "CR"/hide icons before wrapping.
- Risks: user menu loses inline accordion (RailUserMenu); users with `navLayout: 'rail'` in cloud need ignore/migration; rail Playwright + visual baselines to delete/regenerate; revisit with a "More" menu if modules grow past ~7; update DESIGN.md/PRODUCT.md ("two layouts").
- Optional/product decision: "Add store"/search pill in right cluster.

### Advisor 2 — UX specialist (subagent, advisory only; live look at topnav mock user at 1280 + narrow pane)
- Verdict: top bar only, delete the rail. Agrees with Advisor 1 on all main points (4-5 items, filter sidebar 18rem+2rem gap already eats width: collapsed rail ~56px leaves ~900px, expanded 256px leaves ~770px; collapsed rail defaults to icon-only behind tooltips; two-layout maintenance tax incl. rewrite-branch port).
- **Breakpoint VERIFIED in code**: no `mobileBreakpoint` override; Vuetify 4.3.4 default is `'lg'` (`node_modules/vuetify/lib/composables/display.js:9`), i.e. `mobile` is true below ~1280px. So the top bar only ever renders at >=1280px; tablets (incl. landscape 1024px) and small laptops get hamburger + overlay drawer. (Corrects Advisor 1's guessed 1145-1280 / "handover ~960px".)
- Migration: users with `navLayout: 'rail'` switched silently; keep field readable and ignore it for a release, then drop (schema removal needs manual sandbox deploy).
- Still needed on top bar: skip-to-content link; sticky bar must not cover anchors/sticky editor action bar; align bar inner width to content container at 1920; logo link accessible name when compact "CR"; hamburger `aria-expanded` + focus return; user menu keyboard + Escape; overflow ("More" menu) only if ~7+ items.
- Clean-up list: Preferences card, signup question, en/nl keys, mock users + e2e specs using rail, `railToggleLabel`, `RailUserMenu` (check `UserMenuItems` still used), PRODUCT.md line ~36, nav section of frontend.instructions.md.

### Consensus
Both advisors: go top-only on desktop. Decision to delete the rail is now backed by both; remaining questions are about scope/mechanics.

### Q2 — Breakpoint (what counts as "mobile")
- Asked: keep Vuetify default 1280px / lower to 960px / keep 1280 and shrink bar first
- Captured: **Keep 1280px (Vuetify `lg` default), and check the bar for tightness at 1280px first** so it never wraps (hide icons / compact "CR" wordmark if needed). No global `mobileBreakpoint` change. Below 1280px = hamburger + overlay drawer, unchanged.
- Flags: none

### Q1 (resolved) — Backend field depth
- Captured: **Remove `navLayout` everywhere**: Amplify schema `UserSettings.navLayout`, `settings.ts`, Preferences card, signup wizard step/`useSignupFlow`, e2e mock state, en/nl locale keys. User deploys backend manually (`npx ampx sandbox`, never run by Claude); stale cloud values ignored. Must be ported to the rewrite branch via `rest-sync` after the user commits.
- Flags: none

### Q3 — Scope: pure removal vs polish
- Asked: removal only / removal + must-fix polish / removal + full polish
- Captured: user chose **removal + full polish, but NO "Add store" pill**. Search pill also declined for now: "I would take a search, but we'd have to do a completely new brainstorm on that, and I prefer not to implement search JUST YET." Plus: "we should probably check if the menu is using the new style we've decided on as well."
- So in scope: delete rail + `navLayout` everywhere (Q1), keep 1280px breakpoint and check 1280 fit (Q2), all top-bar polish from Advisor 1/2 (active underline + contrast, inactive via muted colour, Admin colour + dashed divider, seam after logo, right-cluster seam, hover/focus ring inset, content-aligned width, sticky, skip-to-content link, dark-mode contrast). OUT of scope: Add store pill, search, "More" overflow menu.
- "New style we've decided on" = very likely the 2026-11-26 Stitch V1.2 merge decisions (`brainstorms/2026-11-26-design-md-stitch-vs-local.md`: 12px cards, paper shadows allowed (no backdrop-blur), pure white light card surface, washi tape, etc.). Observed: root `DESIGN.md` (untracked) STILL describes the OLD style (sharp 2px, "no shadows", "Navigation: Top app bar has a 2px dashed bottom border", mentions rail layout); `vuetify.ts` still has card `rounded: '0'`, `elevation: 0`. i.e. the new style is decided but not yet applied in DESIGN.md/code. Stitch screen header had bg `#F9F5EC` and a 2px *dotted* seam (flagged as drift from spec).
- Flags: need to pin down which reference the app bar must match (see Q4).

### Q4 — Style reference for the top bar
- Asked: Stitch Winkels header / current kraft + polish / update DESIGN.md first
- Captured: user chose **current kraft style + polish**. Bar keeps the existing kraft look (dashed seams, terracotta, Fraunces); no Stitch restyle and no DESIGN.md merge of the 26 Nov decisions in this change. The Stitch restyle of the bar happens later with the rest of the new style.
- Implication: DESIGN.md/PRODUCT.md only need the "two layouts / rail" text removed, not a style rewrite.
- Flags: none

### Q5 — Nav icons
- Asked: keep icon+label / labels only / icon only on Admin
- Captured: **keep icon + label** (verify fit at 1280px; drop icons only if it genuinely doesn't fit).
- Flags: none

### Q6 — Admin item styling
- Asked: terracotta + dashed divider / darker warning / inline
- Captured: **terracotta (same as other links) with a dashed divider before it.** Drops `text-warning` for the Admin link in the top bar. (Mobile drawer Admin item: keep consistent, decide at implementation.)
- Flags: none

### Q7 — Tests
- Asked: update specs + regenerate baselines / specs only
- Captured: **update specs, remove rail mock users, regenerate affected visual baselines** locally (`npm run test:unit`, `npm run test:e2e:mock`; use `E2E_PORT=<n>` private port). Baseline PNGs left uncommitted for the user (never commit).
- Flags: none

### Q8 — Completeness backstop: dummy search bar
- Asked: anything else?
- Captured: user adds: **a search bar in the top bar, with no action (purely visual placeholder), shown only in non-prod and non-test environments.** (Supersedes Q3's "no search" only for this inert, env-gated placeholder; real search still needs its own brainstorm.)
- Env flags found: `import.meta.env.VITE_DEV_MODE` (`.env.development` = true, `.env.example` = false, not set by `amplify.yml`; already used in `useData.ts`); `VITE_E2E_MOCK === 'true'` (mock/Playwright build, built with `--mode development`, so it ALSO loads `.env.development` and gets VITE_DEV_MODE=true); `import.meta.env.DEV/PROD`. `amplify.yml` builds every branch (incl. non-main) with PROD=true; only `main` gets the real Turnstile key.
- Flags: exact gate (local dev only vs. also Amplify non-main branch envs), placement/behaviour of the inert bar, a11y of a non-functional input -> see Q9.

## Open flags (pending input)
- Whether to adopt the top-bar polish fixes in this same change or keep this change to pure removal -> user

## CORRECTION (during implementation, 2026-11-30)
- Vuetify 4.3.4 default thresholds are `sm 600, md 840, lg 1145, xl 1545, xxl 2138` (`node_modules/vuetify/lib/composables/display.js`), NOT lg = 1280. Default `mobileBreakpoint: 'lg'` therefore means `mobile` is true below **1145px**. The advisor/I claimed 1280px; Q2's intent ("keep the Vuetify default, make sure the bar fits at the breakpoint") stands, but the width to verify is **1145px**, not 1280px. Playwright's default 1280px viewport is above it (top bar).
