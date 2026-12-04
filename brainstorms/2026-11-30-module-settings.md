# Module settings: Brainstorm / Discovery Notes
Date: 2026-11-30 · Goal: Let each module own its settings UI (via `index.ts` field), with all values persisted in one shared table, read/written through a `useSettings`-style composable.

## Summary / key decisions
- Scope = per-user settings (Q1).
- ALL existing prefs move into per-module settings; core = Users module (Q2). Access gating is per settings entry via CASL (Q12), not per module.
- API = module `settings.ts` typed defaults -> `useSettings(key, DEFAULTS)` (Q9). Page is fully dynamic over `MODULES`: adding a module needs zero page changes.
- Preferences page stays signed-in only (Q13).
- Styling = new Kraft style from day one: `EditorSection` module cards + `BottomSheetSelect`/`BottomSheetMenu` on mobile; existing prefs restyled as they move (Q14).
- No data migration; old `UserSettings` model/store removed (Q11).
- Loading = sync localStorage cache at boot + one `ModuleSettings.list()` hydrate on login (Q10).
- Behaviour = auto-save; `useSettings` is the single read/write path and persists itself (Q7, Q8). Preferences page only renders cards + toast.
- Storage = `ModuleSettings` model, one row per (userId, moduleKey), JSON `values` (Q4).
- Security = owner-only DB auth (server) + per-entry CASL gate on what the Preferences UI shows (client) (Q5, Q12). `useSettings` itself does not CASL-gate storage; consumers always read their own module's values.
- UI = one Preferences page; each module gets a card rendering its `settingsComponents` entries `{component, ability?}` (Q3, revised by Q12); entry shown if CASL ability passes (default `read` on the module). Card hidden if no entry passes. No routes.

## Initial request (user's words, paraphrased)
- Modules already have an `admin/` folder (auto-routed under `/admin/<slug>/`). Wanted "the same with settings" (SUPERSEDED: not routes, see correction below).
- A `useSettings` composable to store/receive settings.
- `AppModule` in a module's `index.ts` gets a field pointing at component(s) shown in the settings menu, so each module maintains its own settings UI, but values live in one table.

## Codebase facts found (for grounding)
- `AppModule` type: `src/modules/types.ts` (already has `frontPageComponent`, `guestFrontPageComponent`, `profileComponent` as Component fields).
- Admin routes auto-discovered in `vite.config.ts` (~L35): `src/modules/<slug>/admin` -> `admin/<slug>/`.
- `/admin` index page builds cards from route meta `adminCard` + CASL `can('admin', subject)`.
- Existing per-user settings: `useSettingsStore()` (`src/stores/settings.ts`) + `UserSettings` model (one flat column per preference, 5-touchpoint pattern in frontend.instructions.md). Preferences page: `src/modules/users/views/preferences/index.vue`.
- Hardcoded module tunables today: `src/modules/featured/config.ts` (FEATURED_MAX_ACTIVE, FEATURED_INTERVAL_MS, FEATURED_CAPTION_MODE, FRAME_RATIO, upload limits).

## Q&A log
### Q1 — Scope: whose settings?
- Asked: site-wide (admin) vs per-user vs both.
- Captured: **Per-user.** (Not site-wide config; the `featured/config.ts` constants are NOT the target.)
- Implication: this generalizes/replaces the existing `UserSettings` + `useSettingsStore` pattern (one flat column per pref, 5 touchpoints), and the "settings menu" is the user's Preferences area.
- Flags: none

### Correction after Q1 — UI shape (user's words matter)
- NOT route-based: no `settings/` folder auto-routed like `admin/`. "I still want all preferences to be ONE preferences page. So it should be a COMPONENT."
- Each module gets **its own card** on the single Preferences page, which **dynamically renders all components that the module lists in its `AppModule`** (note: "all components" -> possibly a list/array field, not a single `settingsComponent`; to confirm).
- Supersedes my initial reading (settings folder mirroring admin folder + route auto-discovery).
- Process feedback: use the proper question tool (AskUserQuestion), not prose questions.

### Q3 — AppModule field shape
- Asked: array vs single vs array of objects.
- Captured: **Array: `settingsComponents`** (module card renders them in order). Initially plain `Component[]`, no per-entry metadata. **SUPERSEDED by Q12:** entries are `{component, ability?}`.
- Flags: none

### Q2 — Which current prefs move to the generic per-module table?
- Asked (via tool): split vs move everything vs nothing.
- Captured: **Move everything.** "Core can be users" -> theme, language, navLayout, defaultPage, hasSeenPreferencesHint become settings of the **Users module** (`UsersModule`), no special core store/pseudo-module.
- Constraint (user): "Keep security in mind in terms of if a user has access to a module." -> a user must only see/read/write settings of modules they have access to (CASL). Needs a decision on client-only vs server-enforced.
- Known risk to resolve: theme/language/navLayout are needed at app boot before any card renders; localStorage mirror + users-module settings must resolve early.
- Flags: none

### Q4 — Table shape
- Asked: row per user+module (JSON values) vs one row/user JSON keyed by module vs key/value rows.
- Captured: **Row per (userId, moduleKey), JSON `values` blob** (working name `ModuleSettings`). Module's settings load/save together; no schema change per new setting.
- Flags: none

### Q5 — Security / module access
- Asked: how strict should module access be for settings (client-only vs server-validated vs whitelist).
- Captured: **Owner-only DB auth + CASL client gate.** `ModuleSettings` uses owner auth (no cross-user access). No server-side module-access check (worst case: harmless prefs stored for a module the user can't use). **Refined by Q12:** the CASL gate is per settings entry in the UI (default `read` on the module), not a gate inside `useSettings` storage.
- Flags: none

### Q6 — useSettings API / where defaults live
- Asked: module-declared typed defaults vs defaults on AppModule vs untyped get/set.
- Captured: user **unsure** on the API. Stated principle instead: "I do want the components/modules to gather the settings and for the settings page to only save it." Interpretation (to confirm): each module's settings component(s) own/gather their module's values (form state); the Preferences page only orchestrates persisting them (save), not knowing what the fields are.
- Open implications: explicit Save vs auto-save (today: auto-persist + toast per change); live-apply for theme/language/navLayout; consumers (e.g. Tips list) and quick toggles (theme switch in user menu) still need a read/write path to the same persisted values (frontend.instructions rule 5).
- Flags: typed defaults location still undecided.

### Q7 — Collect + save mechanism
- Asked: v-model per module + page saves / components expose save() / auto-save.
- Captured: **Auto-save, no Save button** (keeps today's behaviour: change persists immediately, debounced, with toast).
- Tension with Q6 ("page only saves"): with auto-save, who triggers persistence needs resolving (page watching v-model map vs `useSettings` auto-persisting).
- Flags: resolve in Q8.

### Q8 — Who persists (resolves Q6/Q7)
- Asked: `useSettings` auto-persists vs page watches v-model map and saves.
- Captured: **`useSettings` auto-persists.** Settings components bind directly to `useSettings(module, defaults)` values; composable debounces writes to localStorage + `ModuleSettings` row and is the single read/write path (Tips list, user-menu theme toggle, Preferences cards all share state). Page only renders module cards + shows the "saved" toast. This supersedes the "page only saves" phrasing from Q6.
- Still undecided: where typed defaults live (Q6 flag) — leaning module-owned `settings.ts` typed defaults passed to `useSettings`.
- Flags: none

### Q9 — Types/defaults location
- Asked: module `settings.ts` + hook arg vs `defineSettings()` factory vs defaults on AppModule.
- Captured: **Probably module `settings.ts` exporting typed defaults, passed to `useSettings(module.key, DEFAULTS)`** (stored JSON merged over defaults, so new settings need no migration).
- **Hard requirement (user): fully dynamic.** "If I add a new module, I should not need to modify the settings page." -> Preferences page iterates `MODULES`, renders a card for every module that has `settingsComponents` and passes the CASL read check; card header comes from existing `i18nKey` + `icon`. No per-module edits in the page, no schema change per new module/setting.
- Flags: none

### Q10 — Loading strategy / boot order
- Asked: local cache sync + one list on login vs lazy per module vs Users eager/others lazy.
- Captured: **Local cache sync + one `ModuleSettings.list()` on login.** Shared settings store reads all modules' values from localStorage synchronously at boot (theme/language apply instantly, as today). After login, one list query hydrates the store from the user's rows. `useSettings(key, defaults)` reads/writes that store (no CASL filtering of storage; the gate is per entry in the Preferences UI, see Q12).
- Flags: none

### Q11 — Migration of existing UserSettings data
- Asked: lazy read-fallback vs one-off script vs no migration.
- Captured: **No migration.** Existing `UserSettings` data is dropped; users reset to defaults on next login (accepted trade-off: they lose theme/language/nav layout once). Old `UserSettings` model + old `useSettingsStore` can be removed outright (localStorage `cosplay-settings` key becomes orphaned; may want a one-time cleanup or reuse as a seed — undecided).
- Flags: none

### Q12 — What gates a settings card/component (revises Q3 and Q5)
- Finding: every module grants `Unauthenticated: ['read']`, so a plain `can('read')` gate shows every card to everyone incl. guests.
- Asked: can('read') + signed-in vs optional per-module settingsAbility vs guests local-only.
- Captured: user likes the **optional ability**, but **per settings component, not per module**. Example: "the tips creation setting should only be visible for people who can create, but the grid vs list should be visible for people who can read."
- **Revises Q3:** `settingsComponents` entries are no longer plain `Component`; each entry = `{component, ability?}` where `ability` is `{action, subject?}` (default: `read` on the module's own key). A module's card renders only entries the user passes; card hidden if none pass.
- Revises Q5: CASL gate is per entry, not per module; `useSettings` keeps the same module-level storage row regardless.
- Guest behaviour resolved in Q13.
- Flags: none

### Q13 — Guests
- Asked: signed-in only page vs guests get page with local-only settings.
- Captured: **Preferences page stays signed-in only (`requiresAuth`).** No guest card UI, no guest cloud rows. Boot-critical values (theme/language) still read from the localStorage cache for guests, so existing guest behaviour is unchanged.
- Flags: none

### Q14 — Completeness backstop: styling
- Asked: anything not touched?
- Captured: user: "We should also immediately style it in the new style." -> the new per-module cards/settings components should be built in the "new style" from the start, not restyled later. Which style = being clarified (candidates: Kraft design system in DESIGN.md/design.instructions.md with `EditorSection`/`tactile-card`/`.stitch-divider`; the `BottomSheetSelect`/`BottomSheetMenu` mobile components from the latest commit; or something else).
- Resolved: **Kraft + mobile bottom sheets.** Module cards use `EditorSection` (Kraft: sharp-corner tactile cards, optional washi tape, `.stitch-divider`, pill controls) per DESIGN.md/design.instructions.md; header/layout follow the editors and profile page. Selects/menus use `BottomSheetSelect`/`BottomSheetMenu` on mobile instead of Vuetify dropdowns. Existing prefs are restyled as part of the move to module settings (current page uses `SectionCard`, rounded-xl and inline styles = old style). No glass/shadows/blobs.
- Flags: none

## Open flags (pending input)
- Signup/onboarding wizard (`useSignupFlow.ts`, `signup.vue`) currently seeds language/navLayout/defaults into `UserSettings`; must be rewired to write the Users module settings via `useSettings` -> implementation detail, no decision needed.
- `moduleKey` stored in rows: assumed `AppModule.key` (e.g. `Tip`, stable CASL subject) rather than `slug` -> confirm at implementation.
- Orphaned localStorage key `cosplay-settings`: ignore, or read once as seed for the Users module values -> undecided (low stakes).
- Repo rules to honour in the implementation: schema change needs `npx ampx sandbox` run by user; port to the Quarkus/CDK rewrite branch via `rest-sync` agent (`ModuleSettings` model, `useSettings` data calls, e2e mock in `src/testing/e2e-mock/`); unit/e2e tests touching settings (grep `useSettingsStore`) need updating.
