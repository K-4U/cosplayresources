# Keyboard shortcuts + page-actions dialog: Brainstorm / Discovery Notes
Date: 2026-12-03 · Goal: Settle the design of the app-wide keyboard shortcuts and of a shortcut-triggered dialog that lists/executes per-view actions (each view registers its own).

## Starting point (from the repo, not from the user)
- `todo.md` → "Keyboard shortcuts / quick actions": done = `E` edit, `F` favourite on tip + store detail (`src/composables/useItemShortcuts.ts`, hard-coded `KEYS` map, window `keydown` listener per page, `trackEvent('shortcut_used')`).
- Todo list still open: `S` save draft, `P` publish (needs care), `Esc` back (clashes with dialogs/menus), `/` focus search on lists, `?` cheat sheet, `G`+`T`/`S` jump, and a command palette (Cmd/Ctrl+K) "decide first whether it replaces the single-key shortcuts or sits beside them, reuse the shortcut list so cheat sheet and menu stay in sync".
- Existing guards in `shortcutFromEvent`: ignores modified keys, repeat, composing, defaultPrevented, and targets inside input/textarea/select/contenteditable/role=dialog|menu|listbox. Action returns `false` = not available → key keeps normal behaviour.
- Tests: `tests/unit/item-shortcuts.test.ts`, `tests/e2e/mock-item-shortcuts.spec.ts`.

## Summary / key decisions
- **Audience**: everybody, on desktop. No phone entry point.
- **Dialog is shared, not per page** (user, unprompted): one instance mounted once in `App.vue`, in `src/components/actions/`; registry in `src/composables/` (module-level). Views only *register* their own actions; the dialog renders and executes whatever is registered at that moment.
- **One registry, both surfaces**: an action = id, i18n label + keywords, icon, optional key binding, `permitted` (CASL, hides), `enabled` + `disabledReason` (greys), `run`. The dialog, the single keys and the `?` cheat sheet all read it. Replaces the hard-coded `KEYS` map of `useItemShortcuts`.
- **Registration**: `usePageActions([...])` composable in the view's `<script setup>`; registers on mount, unregisters on unmount, reactive. Global actions ("Go to": tips, stores, My drafts; "App": toggle theme, sign out) defined in one file.
- **Open**: Cmd/Ctrl+K (works in fields) and bare `.` (outside fields). `?` opens it on the shortcuts view. Bare keys are ignored in fields/overlays (as today); modifier combos fire in fields.
- **Keys this round**: keep `E`, `F`; add Cmd/Ctrl+S = save draft (replaces the old bare `S`; works in fields, preventDefault), bare `P` = publish with a confirm step (Enter confirms; same validation as the button), `/` = focus list search. Dropped: Esc-to-go-back (Back stays a button + a dialog entry). Not now: `G` then `T`/`S`.
- **Availability**: CASL-denied = not listed; not ready (invalid publish, nothing to save) = listed, disabled, with a reason; key keeps its normal behaviour.
- **Conflicts**: page wins over global; same-page duplicates warn in dev; unit test guards shipped lists.
- **Shape**: flat list, run closes the dialog, fuzzy search (nl/en), no nested steps or free text.
- **UI**: paper dialog, `kbd` pill per row, plus a discreet "Ctrl K" hint in the top app bar, desktop only (deliberate exception to "bar and drawer list the same items"); verify bar fits at 1145px.
- **Tests**: unit (keys, registry, conflicts, no duplicates; replaces `item-shortcuts.test.ts`) + e2e mock (open keys, search, run, guest, fields, Cmd+S, `P` confirm). Rest-sync: frontend-only, normal merge.
- **Telemetry (my default, not contested)**: `shortcut_used` keeps going with a stable action id as label; add `actions_dialog_opened`.

## Suggested build order
1. Registry + key matching (`useActionRegistry`, bare vs modifier, fields ignored, page-wins) + unit tests.
2. `ActionsDialog` (search, groups, kbd pills, disabled reasons) mounted in `App.vue`; global actions; Cmd/Ctrl+K, `.`, `?`; i18n nl/en; app-bar hint.
3. Port tip + store detail (E, F) to `usePageActions`; delete `useItemShortcuts`.
4. Editors: Cmd/Ctrl+S, `P` with confirm via `useDraftActions`; list pages: `/`.
5. E2E spec; update `todo.md`, `CLAUDE.md`/frontend instructions (shortcuts section).

## Q&A log
### Q0 — Given by the user up front
- Wanted: work on the shortcuts todo, and be grilled.
- Wanted: a dialog triggered by a shortcut that holds actions. Each view defines its own actions that can be executed on that page; the dialog calls those actions dynamically.
- Added mid-session: the dialog lives in shared code, not on the pages (see key decisions).

### Q1 — Audience and devices
- Asked: who presses these shortcuts, on which devices (options: editors/admins desktop; everybody desktop; desktop + touch entry point).
- Captured: **Everybody on desktop.** Regular visitors too, not just editors, so discoverability (cheat sheet / visible hint) matters and actions must be CASL-aware per user (guests see only what they may do). No touch entry point requested (not chosen).
- Flags: none

### Q2 — Single keys vs dialog
- Asked: replace, sit beside with separate lists, or one shared registry.
- Captured: **One registry, both surfaces.** An action is registered once (label, icon, optional key, run, enabled/available). The dialog lists it, the single key triggers it, and the `?` cheat sheet is generated from the same list. Replaces `useItemShortcuts`' hard-coded `KEYS` map.
- Flags: none

### Q3 — Trigger key
- Asked: which key opens the dialog.
- Captured: **Cmd/Ctrl+K and `.`** (bare `.` only fires outside fields, like other single keys; Cmd/Ctrl+K should also work from inside fields).
- Flags: none yet. Still open: where does `?` (cheat sheet) fit; is it a separate view/section in the same dialog?

### Q4 — Dialog contents
- Asked: page actions only / page + global / plus search results.
- Captured: **Page actions + global actions.** Grouped: "This page" (registered by the view), "Go to" (tips, stores, My drafts), "App" (toggle theme, sign out). All filtered by CASL. No content search in the dialog. `?` opens the same dialog on a shortcuts (cheat sheet) view.
- Flags: none

### Q5 — Registration mechanism
- Asked: composable per view / route meta / provide-inject.
- Captured: **Composable per view** (working name `usePageActions([...])`): registers on mount, unregisters on unmount, reactive (label/enabled can depend on view state such as isPublished), actions close over view state. Registry is module-level (shared) so the single dialog mounted once can read it.
- Flags: none

### Q6 — Publish key on editors
- Asked: dialog-only / key with confirm / plain key.
- Captured: **`P` opens a confirm step** ("Publish changes?"), Enter confirms; respects the same disabled/validation rules as the Publish button.
- Flags / consequence to resolve (Q7): editors are mostly typing in fields, and bare letters are ignored in inputs/textareas/dialogs, so bare `S`/`P` only fire when focus is outside a field. Decide whether editors also get modifier combos (Cmd/Ctrl+S) that work inside fields.

### Q7 — Keys inside fields on editors
- Asked: how S / P are reachable while typing.
- Captured: **Cmd/Ctrl+S saves the draft** (works inside fields, `preventDefault` stops the browser's save-page). `P` stays a bare key (outside fields, with confirm); inside a field, Publish is via Cmd/Ctrl+K. So the registry needs two kinds of binding: bare key (ignored in fields) and modifier combo (fires in fields).
- Flags: none

### Q8 — Esc on editors
- Asked: Esc = go back vs clashes.
- Captured: **Drop Esc-to-go-back.** Esc keeps its normal job (close overlays, blur). Back stays on the Back button and as a "Back" entry in the dialog.
- Flags: none

### Q9 — Scope of this round
- Asked: which remaining todo keys to build now.
- Captured: **`/` focus list search/filter** (list views register a "Search" action) and **`?` opens the dialog on the shortcuts view** (cheat sheet from the registry). **`G` then `T`/`S` sequences: not now** (the dialog's "Go to" group covers jumping). Esc-back dropped (Q8).
- Flags: none

### Q10 — Key conflicts
- Asked: who wins when two actions want the same key.
- Captured: **Page wins over global.** Two actions on the same page with the same key: dev console warning + a unit test that the shipped lists have no duplicates.
- Flags: none

### Q11 — Unavailable actions
- Asked: hidden vs disabled.
- Captured: **CASL-denied → not listed at all. State-based (publish invalid, nothing to save) → listed but disabled with a short reason.** The key does nothing and keeps its normal behaviour when unavailable (same as today's `return false`). So an action has two predicates: `permitted` (hide) and `enabled` + `disabledReason` (grey).
- Flags: none

### Q12 — Action shape
- Asked: flat vs nested vs free text.
- Captured: **Flat list; running an action closes the dialog.** Fuzzy search over labels + keywords in the active language (nl/en). No nested steps or input in this round. Theme toggle = a single "Toggle theme" action.
- Flags: none

### Q13 — Presentation
- Asked: look, hints, phones.
- Captured: **Paper-look centred dialog** (search on top, grouped list, key shown as a `kbd` pill per row), **plus a small discreet "Ctrl K" hint button in the top app bar (desktop only)**. Nothing on phones / below the `mobile` breakpoint. Nav rule applies: top bar and mobile drawer list the same items, so the app-bar hint being desktop-only is a deliberate exception to flag in the code. Check the bar still fits at 1145px.
- Flags: none

### Q14 — Where it lives
- Asked: shared layer vs AppModule vs Pinia store.
- Captured: **Shared layer**: `src/components/actions/` (`ActionsDialog`, mounted once in `App.vue`) + `src/composables/` (`useActionRegistry` module-level, `usePageActions`). Global actions defined in one file. Labels via i18n keys (nl + en). Not a feature module (cross-cutting, no CASL subject/menu entry).
- Flags: none

### Q15 — Tests and rest-sync
- Asked: which test layers ship.
- Captured: **Unit** (key matching bare vs modifier, registry, page-wins conflicts, permitted/enabled, no duplicate keys in shipped lists; replaces `item-shortcuts.test.ts`) **and E2E on the mock build** (Cmd+K / `.` / `?` open it, search, run an action, guest sees fewer actions, bare keys ignored in fields, Cmd+S in an editor, `P` confirm; extends `mock-item-shortcuts.spec.ts`). **Rest-sync:** ticked as a note: the work is frontend-only with no Amplify data calls, so the rewrite branch picks it up via the normal merge; no port expected (still check the e2e mock isn't touched).
- Flags: none

### Q16 — Round 2: which views get actions
- Asked: which of the remaining views to cover (profile + preferences, admin pages, news list/detail, My drafts + "Show draft" + comments).
- Captured: **All four groups, in one round.**
- Flags: none

### Q17 — Ctrl/Cmd+S on editors
- Asked: always swallow, or only when it saves.
- Captured: **Always swallow** on an editor. The browser's "Save page as" never opens there; with nothing to save (or busy) the key does nothing and the action is greyed out. Needs a registry option: a greyed-out action can still keep its key (`keepKeyWhenDisabled`), default stays "key falls through".
- Flags: none

### Q18 — Admin list pages
- Asked: same as public lists, or also row actions.
- Captured: **Same as public lists**: `/` search, Add, view toggle where there is one. Row-level actions stay on the buttons.
- Flags: none

### Q19 — Comments
- Asked: just "Write a comment", write + per-comment reply/delete, or none.
- Captured: **Write, plus reply and delete per comment.** Needs a way to name which comment an action is for (decide in the build).
- Flags: none

### Q20 — After round 2: more asks while building
- Asked (by the user, unprompted): on the tips and stores lists an action + shortcut for "My favourites" and "My tips/stores"; global "Go to" entries for the same; those inset under Tips & Tricks / Stores with a tree line; "Go to" entries for profile and preferences; and "should the global go-tos not be defined per module?"
- Captured: **`F` / `M` on the lists** toggle the quick filters (labels "Filter: …" / "Remove filter: …"). **"Go to" is declared per module** (`AppModule.goTo`: the views of a list, the user menu's pages); `useGlobalActions` only keeps Home, My drafts and Admin. **Inset** = `parentId` on an action, drawn under its parent with a tree line while nothing is typed; a search lists flat. On equal search scores the shorter label ranks first ("my stores" finds "My stores" before "My favourite stores").
- Flags: none

## Build log (what was done, and when)
All on 2026-12-03, in this order:
1. **Base**: action registry (key matching, page-wins, permitted/enabled), search, `ActionsDialog` + cheat sheet, global actions, Ctrl/Cmd+K, `.` and `?`, app-bar hint, confirm service. Unit tests + e2e dialog spec.
2. **Moved the existing keys**: `E`/`F` on tip and store detail pages (plus Delete, Back, Retake screenshot) onto `usePageActions`; `useItemShortcuts` removed.
3. **Editors and lists**: `useDraftPageActions` (Save with Ctrl/Cmd+S, Publish with `P` after a confirm, Unpublish, Discard, Back) on the tip, store and news editors; `/` search, view toggle, clear filters and Add on the lists.
4. **E2E speed-up** (asked for mid-session): `just e2e` runs only the specs touching your changes, `just e2e-all` runs everything once at the end.
5. **Round 2** (Q16-Q19): Ctrl/Cmd+S always claimed on editors (`claimKeyWhenDisabled`); actions for profile edit, preferences, password, news list/detail, admin lists (search, Add, Back), "Show draft" on the editors, My drafts, and comments (Write a comment; Reply / Edit / Delete per comment, found by typing: `searchOnly`, `labelParams`, `metricId`).
6. **Round 3** (Q20): `F`/`M` quick-filter actions on tips and stores, "Go to" per module with inset entries, profile and preferences in "Go to", shorter-label tie-break in the search.
Still open: admin tag editors, the admin users list.

## Open flags (pending input)
