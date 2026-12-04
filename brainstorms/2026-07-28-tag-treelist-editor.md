> **DONE** 2026-07-28 · commit 5859cbf "feat: enhance tag and category management with new functionalities and UI improvements"

# Tag Treelist Editor: Brainstorm / Discovery Notes
Date: 2026-07-28 · Goal: Replace the separate "tag categories" + "tags" admin pages (for both Tip tags and Store tags) with a single drag-and-drop treelist per module, using only Vue + Vuetify components.

## Summary / key decisions
(running synthesis, updated as you go)

## Context gathered from codebase (before asking questions)
- Data model (amplify/data/resource.ts):
  - `StoreTagCategory` { name, slug, sortOrder, tags: hasMany StoreTag } / `StoreTag` { name, slug, color, categoryId, category: belongsTo }
  - `TipTagCategory` { name, slug, sortOrder, tags: hasMany TipTag } / `TipTag` { name, slug, color, categoryId, category: belongsTo }
  - Neither `StoreTag` nor `TipTag` has its own `sortOrder` field today — only categories do. Tags are currently always displayed alphabetically within a category.
- Current admin pages (4 total, to be replaced):
  - `src/modules/tips/admin/tag-categories.vue` — flat list CRUD for TipTagCategory (name, sortOrder)
  - `src/modules/tips/admin/tip-tags.vue` — flat list CRUD for TipTag (name, color, categoryId via a `<v-select>` dropdown)
  - `src/modules/stores/admin/tag-categories.vue` — flat list CRUD for StoreTagCategory (name, sortOrder)
  - `src/modules/tips/admin/tags.vue` — **found bug**: this manages `StoreTag` (not TipTag!) despite living under `tips/admin/` and declaring `subject: 'Tip'` in its page meta; title says "Store Tags". It's the de-facto Store tags editor but has no category dropdown UI wired in despite StoreTag having categoryId (unlike tip-tags.vue which does have the dropdown). Likely a copy/paste leftover from before StoreTagCategory existed.
- All 4 pages follow the same pattern: `useData()` client, `useToastStore()`, i18n keys under `admin.content.*`/`admin.tags.*`/`admin.tipTags.*`/`admin.storeTagCategories.*`, `ConfirmDialog` component for deletes, inline edit-in-place rows (no modal).
- Confirmed via Context7 docs: this installed Vuetify version (`^4.0.7`, the stable `vuetify` package) has NO built-in drag-and-drop prop on `<v-treeview>`/`<v-treeview-item>` (its prop list has no `draggable`). The Vuetify blog's drag-and-drop composables (`createSortable`, `useDragDrop`) belong to a *different, experimental* package (`@vuetify/v0`), not what's installed here. So any drag-and-drop must be hand-built (native HTML5 Drag and Drop API: `draggable` attribute + `dragstart`/`dragover`/`drop` handlers) on top of plain Vuetify components — no third-party DnD library, per the "only Vue and Vuetify components" instruction.
- Native HTML5 drag-and-drop is desktop/mouse-only by default — it does not work with touch (mobile browsers don't fire `dragstart` from touch) and is not keyboard-operable, which is an accessibility concern.

## Q&A log

## Open flags (pending input)

## Q&A log
### Q1 — Page scope & component sharing
- Asked: Replace all 4 old pages (TipTagCategory, TipTag, StoreTagCategory, misplaced StoreTag page) with 2 new pages total (one per module), built as a single shared reusable component (e.g. TagTreeEditor.vue) parameterized by model/i18n, since Tip and Store tag/category models are structurally identical?
- Captured: Confirmed — 2 pages total, one shared component. (Also implicitly fixes the tags.vue misplacement bug since it's being replaced.)
- Flags: none

### Q2 — What drag-and-drop accomplishes
- Asked: Should DnD only re-parent tags between categories, or also support reordering tags within a category (needs new Tag.sortOrder schema field) and/or reordering categories themselves (top-level drag, replacing manual sortOrder number entry)?
- Captured: Re-parenting tags between categories AND reordering categories themselves via top-level drag (replacing/complementing the manual sortOrder field). Tag-within-category reordering NOT requested (tags stay alphabetical within a category, no new Tag.sortOrder field needed).
- Flags: Category reordering via drag will need to persist new sortOrder values for all affected categories after a drop (e.g. renumber all categories 1..N, or use fractional/gap-based sortOrder to avoid rewriting every row) — implementation detail to settle later.

### Q3 — Non-drag fallback for accessibility
- Asked: Native HTML5 DnD is mouse-only (no touch, no keyboard). Acceptable as-is (admin/desktop only), or add a fallback action?
- Captured: Add a fallback — a "Move to category ▸" kebab-menu action on each tag (and presumably a "Move up/down" or similar for category reordering) so the same operations are reachable without dragging.
- Flags: none

### Q4 — Category deletion with existing tags
- Asked: Block deletion while tags remain, auto-move tags to Uncategorized then delete, or allow delete leaving orphaned tags?
- Captured: Block deletion while the category still has tags; show a clear message telling the user to move/delete tags first.
- Flags: none

### Q5 — Uncategorized bucket
- Asked: Always show a permanent, un-deletable, un-renameable "Uncategorized" node as the home for categoryId=null tags and a valid drop target?
- Captured: Confirmed — yes, always-visible permanent Uncategorized node.
- Flags: none

### Q6 — Empty categories as drop targets
- Asked: Should zero-tag categories still render expanded/visible as a valid drop zone, rather than collapsing/hiding?
- Captured: Confirmed — yes, always expanded/visible even with 0 tags.
- Flags: none

### Q7 — Edit UX: inline vs dialog
- Asked: Keep inline edit-in-place rows, or switch add/edit to a dialog/modal (rows now also carry drag handle + kebab menu, which would be cramped with inline inputs too)?
- Captured: Switch to a dialog/modal for both add and edit of tags and categories. Rows in the tree stay display-only (drag handle, name/color/slug display, kebab menu with Edit/Delete/Move-to-category actions); editing opens a dialog.
- Flags: none

### Q8 — Implementation base component
- Asked: Use <v-treeview> (arbitrary-depth, no official DnD hooks) or hand-roll a fixed 2-level structure (categories via v-expansion-panels/v-list-group, tags as rows/chips inside) with native HTML5 DnD wired onto our own markup?
- Captured: Hand-roll the 2-level structure (not <v-treeview>) — simpler to wire drag events onto directly since depth is fixed at 2 (category -> tags, no nested tags).
- Flags: none

### Q9 — "Add" affordance placement
- Asked: Where should add-category/add-tag buttons live?
- Captured: Top-level "+ Add category" button. "+ Add tag" button on each real category's header only — NOT on the Uncategorized panel (no dedicated way to directly create a new tag straight into Uncategorized; a tag can be created in a category and moved there via drag/kebab-menu if truly needed).
- Flags: none

### Q10 — Search/filter
- Asked: Add a search/filter box now, or skip for v1?
- Captured: Add a search/filter box now (filters tags by name across categories; categories containing a match should stay expanded/visible).
- Flags: exact filter UX (highlight matches vs. hide non-matching categories entirely) to be decided during implementation — default to: only show categories that have at least one matching tag (plus Uncategorized if it matches), auto-expanded.

## Summary / key decisions
1. Replace all 4 old pages with 2 new pages (Tips, Stores), built on one shared component (e.g. `TagTreeEditor.vue`) parameterized by model/i18n — implicitly fixes the tags.vue misplacement bug.
2. DnD scope: re-parent tags between categories (categoryId update) AND reorder categories themselves (top-level drag, replacing manual sortOrder entry). No tag-within-category reordering (stays alphabetical, no new schema field).
3. No third-party DnD lib — hand-roll drag via native HTML5 DnD (draggable + dragstart/dragover/drop) on a hand-rolled 2-level structure (v-expansion-panels/v-list-group for categories, rows/chips for tags inside) — NOT <v-treeview> (arbitrary-depth, no official DnD hooks).
4. Accessibility fallback: kebab-menu "Move to category ▸" action on each tag (and up/down move actions for categories) so all operations work without dragging.
5. Category delete blocked while it still has tags (clear error message) — no cascade, no auto-move.
6. Permanent, always-visible, un-deletable/un-renameable "Uncategorized" node/panel for categoryId=null tags; also a valid drag/kebab-menu target.
7. Categories with 0 tags still render expanded/visible as a valid drop zone.
8. Add/Edit switches from inline edit-in-place to a dialog/modal (rows stay compact: drag handle, name/color/slug, kebab menu).
9. Add affordances: top "+ Add category" button; "+ Add tag" button on each real category header only (not on Uncategorized).
10. Add a search/filter box now (filter by tag name; show only categories with a match, auto-expanded, plus Uncategorized if it matches).
11. Slug is auto-derived from name via existing `slugify()` helper in both old pages — reuse as-is, no new question needed.

## Open flags (pending input)
- Category-reorder persistence strategy (renumber all sortOrder values on drop vs. fractional/gap-based sortOrder) — implementation detail, no user input needed, will decide during build.
- Search/filter exact behavior (hide non-matching categories vs. just highlight) — defaulting to hide non-matching, decided above, not truly blocking.
