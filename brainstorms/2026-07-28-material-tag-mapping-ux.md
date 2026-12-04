> **DONE** 2026-07-28 · commit 559aadb "feat: enhance materials management with improved search, tagging, and UI components"

# Material → Store Tag mapping: Brainstorm / Discovery Notes
Date: 2026-07-28 · Goal: Redesign the admin "Materials" page UX so a single material can be hooked to multiple store tags easily, with proper autocomplete, replacing the current clunky one-row-per-mapping flat list.

## Context gathered from codebase
- Model: `MaterialMapping { materialName: string, tagId: id }` (`amplify/data/resource.ts:191`) — one row per (material, tag) pair. **No schema change needed for multi-tag support** — nothing stops multiple rows sharing the same `materialName` with different `tagId`s today; the consumer (`TipRelatedStores.vue`) already collects *all* tagIds across matching rows for a material. The problem is purely the admin UI/UX for creating & viewing these mappings.
- Current page (`src/modules/tips/admin/materials.vue`):
  - One add-form: free-text `materialName` field + single `v-autocomplete` (tag, single-select) + Add button.
  - "Unmapped Materials" section: chips of material names (scraped live from all Tips' `requiredMaterials[]`) that have zero mapping rows yet; clicking a chip pre-fills the text field (but not the tag).
  - Once a material has ANY mapping row, it disappears from "Unmapped" — so adding a 2nd/3rd tag to an already-mapped material requires manually retyping the exact material name into the free-text field with **no autocomplete/suggestion at all**, high risk of typos creating a orphaned near-duplicate material name that silently won't match anything.
  - The mapping list at the bottom is a flat list, one row per (material, tag) pair — a material with 3 tags shows as 3 separate rows with the same material name repeated, no grouping.
- Consumer: `TipRelatedStores.vue` reads a tip's `requiredMaterials: string[]`, looks up all `MaterialMapping` rows whose `materialName` (case-insensitive) matches, collects the `tagId`s, and finds Stores whose `tagIds` array contains any of them — this is how "materials used in a tip" cross-reference to "stores that sell tag X" on the tip detail page.
- Related admin pages reviewed today for conventions: `TagTreeEditor.vue`/`TagCategoryPanel.vue` (new shared components), `ConfirmDialog.vue`, `useData()` composable, `useToastStore()`.

## Summary / key decisions
(to be filled in as the interview progresses)

## Q&A log

## Open flags (pending input)
### Q1 — Display structure
- Asked: Flat one-row-per-mapping list vs. grouped one-row-per-material with tags as removable inline chips vs. master-detail split pane?
- Captured: Grouped-by-material list — one row per unique material name, all linked tags shown as removable chips inline on that row, with an inline "+ tag" affordance to add more tags to that material directly on the row.
- Flags: none

### Q2 — Material name autocomplete source
- Asked: What should the material-name input suggest from — all known material names (mapped+unmapped) with free-text fallback, unmapped-only, or two separate inputs?
- Captured: Single combobox-style autocomplete sourced from ALL distinct material names seen across tips (mapped or unmapped), case-insensitive matching, still allowing free typing for genuinely new names not seen anywhere. Directly fixes the "no autocomplete when adding a 2nd tag to an existing material" complaint.
- Flags: none

### Q3 — Unify into one list (remove separate Add form + Unmapped section)
- Asked: Collapse today's 3 sections (Add mapping form, Unmapped Materials chips, flat mapping list) into ONE unified always-visible searchable list of every material name ever seen in a tip (0, 1, or many tags), with inline "+ Add tag" per row?
- Captured: Confirmed. One list, top search/filter box to find a material, plus an explicit separate action to add a brand-new material name not seen in any tip yet (for pre-seeding tags before any tip references that material).
- Flags: none

### Q4 — Unmapped triage visibility
- Asked: Should unmapped materials be visually flagged and easy to filter to, to preserve the "to-do list" value of today's Unmapped section?
- Captured: Yes — a warning-colored badge/dot on unmapped rows, an "unmapped only" filter toggle, and unmapped rows sort first by default.
- Flags: none

### Q5 — Tag chip removal confirmation
- Asked: Should removing a single tag chip from a material row be instant, or require a confirm dialog (matching current delete-button behavior)?
- Captured: Require a confirm dialog before removing any tag chip (consistent with current app's confirm-before-delete pattern).
- Flags: none

### Q6 — Mechanism for registering a brand-new material name
- Asked: Confirm "add new material name" action creates a placeholder MaterialMapping row (materialName set, tagId null) — same mechanism the current code already supports (tagId is optional in schema) — rather than needing a new entity/table.
- Captured: Confirmed. No schema change needed; reuse existing optional-tagId MaterialMapping row as the placeholder mechanism.
- Flags: none

### Q7 — Case-insensitive duplicate handling
- Asked: If admin types "EVA Foam" but "Eva foam" already exists, how to reconcile?
- Captured: Auto-match existing casing — typing a case-insensitive match jumps to/highlights the existing row instead of creating a near-duplicate. User extended scope: this same case-insensitive auto-match/normalization should ALSO apply where a user enters a required material name on a tip (tip editing form), not just the admin materials page — so tips and admin mapping use the same canonical-casing source of truth and never fork into near-duplicate names.
- Flags: Need to locate the tip-editing UI where `requiredMaterials` free-text entries are added, to apply the same case-insensitive-match-to-existing-name autocomplete/normalization there. This is now in scope alongside the admin page redesign.

### Q8 — Upgrade tip's Required Materials input
- Asked: Should MaterialsInput.vue (currently a free-text comma-separated v-text-field) be upgraded to a v-combobox (multiple mode, chips, autocomplete against the same distinct-material-name list as the admin page), keeping free-text fallback for genuinely new names?
- Captured: Yes. This becomes part of the scope: `src/modules/tips/components/MaterialsInput.vue` gets rebuilt as a v-combobox, sharing a single "all distinct material names" data source/composable with the admin materials page, so casing/typo normalization is consistent everywhere materials are entered.
- Flags: none

### Q9 — Tag-select control
- Asked: Confirm inline "+ Add tag" per row uses v-autocomplete (multiple mode, chips), same component/pattern as today's single-tag picker.
- Captured: Confirmed.
- Flags: none

### Q10 — Visual consistency with TagTreeEditor
- Asked: Reuse TagTreeEditor/TagCategoryPanel visual patterns, or keep it a simpler flat list since materials aren't hierarchical?
- Captured: Reuse TagTreeEditor/TagCategoryPanel visual patterns (card/row styling, spacing, chip treatment, kebab-menu conventions) for visual consistency across admin pages, even though the materials list itself stays flat (non-hierarchical).
- Flags: none

### Q11 — List sort order
- Asked: Within the unmapped-first grouping, sort alphabetically or by tip-usage count?
- Captured: Alphabetical within each group (unmapped first, then mapped, both A-Z).
- Flags: none

### Q12 — Completeness backstop
- Asked: Anything else not yet covered (a11y, keyboard nav, whole-material deletion, performance, etc.)?
- Captured: Accessibility must be explicitly addressed — vue-a11y skill invoked for this implementation. Applies to: v-combobox/v-autocomplete multi-select controls (material name entry in MaterialsInput.vue, tag entry per row), chip removal buttons (need accessible labels, not icon-only with no text alternative), confirm dialog before tag-chip removal (focus management: focus returns to a sensible element after confirm/cancel), and the unified list itself (proper labeling, visible focus states, unmapped-badge must not rely on color alone — needs text/icon + color).
- Flags: Apply vue-a11y skill guidance (aria-components.md combobox pattern, focus-management.md for dialogs) during implementation of: TagTreeEditor-style unified materials list, v-autocomplete multi-tag picker, v-combobox MaterialsInput, and the tag-removal confirm dialog.

## Summary / key decisions
1. Replace today's 3-part materials admin UI (add form + Unmapped Materials chips + flat mapping list) with ONE unified, always-visible, searchable list — one row per distinct material name (grouped, not one row per mapping).
2. Material names sourced from all distinct names ever seen across all Tips' `requiredMaterials` (case-insensitive canonical set), plus any placeholder-only names (MaterialMapping row with tagId=null) pre-registered via an explicit "add new material name" action — no schema change needed (tagId already optional).
3. Each row shows its tags as removable chips + an inline "+ Add tag" control using `v-autocomplete` (multiple mode, chips) — same pattern as today's single-tag picker, just multi-select.
4. Removing a tag chip requires a confirm dialog (matches existing app-wide confirm-before-delete convention).
5. Unmapped materials get a warning badge/dot, sort first by default, and have a dedicated "unmapped only" filter toggle. Within each group (unmapped/mapped), sort alphabetically A-Z.
6. Case-insensitive name collisions auto-match to the existing canonical casing rather than creating near-duplicate rows — both in the admin unified list AND in the tip's Required Materials field.
7. Scope expansion: `src/modules/tips/components/MaterialsInput.vue` (currently a free-text comma-separated v-text-field) gets rebuilt as a `v-combobox` (multiple mode, chips, autocomplete against the same distinct-material-name source used by the admin page), with free-text fallback for genuinely new names. Ideally share one composable/data-source between admin page and this component to guarantee consistent casing/normalization everywhere.
8. Visually reuse TagTreeEditor/TagCategoryPanel's card/row styling and conventions for consistency with the recently-built tag treelist admin pages, even though the materials list itself is flat/non-hierarchical.
9. Accessibility is explicit scope: apply vue-a11y skill patterns (ARIA combobox pattern, focus management for the confirm dialog, non-color-only unmapped indicator, accessible labels on chip-remove buttons) throughout implementation.

## Open flags (pending input)
- Need to locate/confirm the tip-editing form flow end-to-end (add.vue / edit.vue / TipAddWizard.vue) to ensure MaterialsInput.vue upgrade integrates cleanly in all tip creation/edit entry points.
- Whether to extract a shared composable (e.g. `useMaterialNames()`) for the distinct-material-name list, consumed by both the admin materials page and MaterialsInput.vue — recommended but not yet explicitly confirmed with user; will decide during implementation as the natural DRY approach.
