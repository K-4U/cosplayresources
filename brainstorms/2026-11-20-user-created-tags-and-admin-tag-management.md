# User-Created Tags + Admin Tag Management: Brainstorm / Discovery Notes
Date: 2026-11-20 · Goal: Let users create tags (for Stores and Tips) when they don't exist yet; let admins merge, rename, and remove tags.

## Summary / key decisions
(running synthesis, updated as you go)
1. Any signed-in user can create a StoreTag/TipTag (guests cannot). Creation happens from the tag picker.
2. New user-created tags are Uncategorized (categoryId null) and live immediately; no approval step.
3. Duplicate check on slug (reuse existing tag instead of creating).
4. Merge A into B: re-point all tagIds (dedupe) + MaterialMapping.tagId, then delete A. No alias. Runs server-side in a Lambda (see Q13, supersedes client-side), source deleted last so it's retryable.
5. Remove tag: blocked while in use; dialog offers merge-into-another or force delete (strips from all items + MaterialMappings). Unused tags delete directly.
6. Rename re-derives slug; slug collision blocks and points to merge.
7. Merge dialog: admin picks per field (name/color/category) from A or B for the survivor.
8. Merge starts from a per-tag kebab "Merge into..." only (UX-specialist reviewed, user confirmed); editor-level dialog, searchable same-type target picker, plain-language summary, "Merge and delete 'A'" button, a11y pitfalls noted in Q8.
9. Usage counts shown only inside merge/delete dialogs.
10. Audit log: admin merge/rename/delete + user tag creation.
11. Name rules: trim, 2-30 chars, Unicode letters/numbers/spaces/hyphens, non-empty slug.
12. User creation goes through a `createTag` custom mutation + Lambda (validation, server-side slug dedupe, audit). No schema `create` grant for authenticated users (refines #1).
13. Merge/force-delete/usage count run server-side (Lambda).
14. Tags are created on submit of the shop/tip (pending chips in picker), not on selection.
15. Create-in-picker on shop add/edit and tip add/edit only; not on filters. TagSelector gets a `creatable` prop.
16. Admin AND Moderator can rename, merge, remove tags (widens "admin only" from the original request; Lambdas and tag model write auth must allow both groups).
17. No abuse cap for now; audit log is the trail.
18. Stale tag ids: strip unknown ids at save time.

## Build checklist (derived)
- amplify/data/resource.ts: custom mutations `createTag`, `mergeTags`, `deleteTagForce`, query `tagUsage` (Admin+Moderator for last three; `createTag` any authenticated). Tag models write auth: Admin + Moderator.
- New Lambdas under amplify/functions/ (name validation, slug dedupe, scans of Store/Tip/MaterialMapping incl. soft-deleted, delete source last, audit via same logic as log-audit-event).
- src/composables/useAuditLog.ts: add 'StoreTag' | 'TipTag' to EntityType.
- TagSelector.vue: `creatable` + tag type, pending chips; create-on-submit in store add/edit and tip add wizard/edit; strip unknown ids on save.
- TagTreeEditor.vue (+ TagCategoryPanel.vue): kebab "Merge into..." and a merge dialog, force-delete dialog with usage counts, rename slug-collision handling, aria-label "Actions for {tag}", Moderator access via CASL.
- i18n keys in en.json + nl.json.
- e2e mock (src/testing/e2e-mock) for the new mutations + tests.
- Port to Quarkus/CDK rewrite branch via rest-sync after commit on main.
- Not discussed, default to none: tag name translations (single string), seed changes.

## Context gathered from codebase (before asking questions)
- Models (amplify/data/resource.ts): `StoreTag` / `TipTag` { name, slug, color, categoryId -> StoreTagCategory/TipTagCategory }. Auth today: publicApiKey read, **Admin group only** for write — so regular users cannot create tags at all.
- Tags are referenced by id from: `Store.tagIds: string[]`, `Tip.tagIds: string[]`, and `MaterialMapping.tagId` (materialName -> tag; tips only).
- `TagSelector.vue` is a `v-autocomplete` (multiple, chips) over existing tags only — no "create new" path.
- Admin UI already exists: `src/components/admin/TagTreeEditor.vue` (from 2026-07-28 treelist brainstorm): categories + tags, drag to re-parent, dialog add/edit, delete, Uncategorized bucket, category delete blocked while tags remain.
- Tag categories exist (tags are grouped), so a user-created tag has to land somewhere (Uncategorized?).

## Q&A log
### Q1 — Who can create a tag
- Asked: Any signed-in user creating from the tag picker on shop/tip add+edit forms (guests excluded), or stricter (reputation, per-user cap)?
- Captured: Yes, any signed-in user. No stricter limits stated.
- Flags: (Superseded by Q12: creation goes through a Lambda mutation, no model `create` grant.)

### Q2 — Where a user-created tag lands
- Asked: Uncategorized + live now, user picks category, or pending until admin approval?
- Captured: Uncategorized (categoryId = null), visible immediately. No approval queue, no status field.
- Flags: none

### Q3 — Duplicate prevention
- Asked: Slug-match and reuse existing, block with error, or allow duplicates?
- Captured: Match on slug and reuse the existing tag (picker selects it instead of creating). Admin merge is the backstop for races/near-duplicates.
- Flags: none

### Q4 — Merge semantics
- Asked: Re-point + delete source, keep alias, or server-side Lambda?
- Captured: Re-point everything referencing A to B (Store/Tip tagIds deduped, MaterialMapping.tagId), then delete A. No alias. Chosen option described it as done by the admin page per affected item (client-side).
- Flags: Client-side merge is not atomic (partial failure leaves mixed state; admin closing the tab mid-merge). Also: Store/Tip writes are owner/Moderator/Admin only, Admin group is covered. Order of ops to be decided at build (re-point first, delete A last, so a failure is retryable).

### Q5 — Removing a tag that is in use
- Asked: Allow + strip, block while in use, or block + offer merge?
- Captured (user's own words): "Block while in use, offer merge or force delete, stripping it from all items." So: default delete is blocked while the tag is used; dialog offers (a) merge into another tag, or (b) force delete which strips the id from all Store/Tip tagIds (incl. soft-deleted) and removes MaterialMappings pointing at it.
- Flags: Unused tags delete directly (assumed, confirm if needed). Force delete should show the usage count and require explicit confirmation.

### Q6 — Rename semantics
- Asked: Update slug + block collisions, keep old slug, or allow silent collisions?
- Captured: Rename re-derives slug; if it collides with another tag's slug, block and point to the merge flow. Slug is not used in URLs (verified: only TagTreeEditor/seed use it; filters use ids), so it only drives dedupe.
- Flags: none

### Q7 — Merge survivor fields
- Asked: B's name/color/category always win, or admin picks per field?
- Captured: Admin chooses per field (name, color, category) in the merge dialog, A vs B.
- Flags: If admin picks A's name for the survivor, the slug must be re-derived and checked against collisions (B itself is fine; A is being deleted).

### Q8 — Merge entry point in TagTreeEditor
- Asked: Kebab "Merge into...", multi-select + Merge, or both?
- Captured: User did not pick; asked to consult the ux-specialist agent. Its recommendation (agent output, not yet confirmed by user): ship option 1 only, "Merge into..." in each tag's kebab menu under Edit, above "Move to category"; defer multi-select. Rejected drag-onto-tag (collides with re-parent drag, not keyboard/touch operable).
  - Dialog design: editor-level dialog titled "Merge 'A' into...", searchable same-type autocomplete excluding A (category as subtitle, closest names first), per-field survivor choices, re-point counts, plain-language summary ("12 shops and 3 tips move to 'Wig'; 'Wigs' is deleted"), optional swap-direction control, confirm button "Merge and delete 'A'" (not autofocused).
  - Pitfalls: kebab buttons need aria-label "Actions for {tag}"; after merge return focus to survivor/search + aria-live announcement, keep search term after reload; slug collision if A's name is kept; disable Merge when tag is the only one of its type; no undo.
- Confirmed by user: kebab "Merge into..." only. No multi-select, no drag-onto-tag.
- Flags: none

### Q9 — Usage counts in admin editor
- Asked: Count on every tag row, only in dialogs, or none?
- Captured: Only inside the delete/merge dialogs (fetched on demand), not on every row.
- Flags: none

### Q10 — Audit logging
- Asked: Which tag actions go in the AuditLog?
- Captured: Admin merge/rename/delete AND user tag creation. Include entityType StoreTag/TipTag, ids, and for merge/force-delete the affected item counts.
- Flags: Check useAuditLog write permissions: users creating tags would need to write AuditLog entries (currently likely admin/owner scoped) -> verify at build.

### Q11 — Tag name rules
- Asked: Constraints on user-typed names.
- Captured: Trim (collapse whitespace), 2-30 chars, letters/numbers/spaces/hyphens only. Reject names that yield an empty slug. Same rules client-side and enforced in the create path.
- Flags: "letters" should include accented letters (user base is Dutch/English); regex must be Unicode-aware. Server enforcement: Amplify models have no validation hook, so true enforcement needs a custom mutation/Lambda, or accept client-only validation. Decide at build/Q12.

### Q12 — Create path enforcement
- Asked: Custom mutation + Lambda vs direct model create for authenticated users.
- Captured: Custom mutation + Lambda (`createTag(type, name)`): validates name rules, slug-dedupes server-side (returns existing tag), forces categoryId null/no color, writes audit entry itself. StoreTag/TipTag models stay Admin-write only (supersedes Q1's schema note). Follows existing log-audit-event pattern. Audit entries from users are fine since logging goes through the `logAuditEvent` mutation (AuditLog model itself is Admin-only).
- Flags: `EntityType` union in useAuditLog.ts needs 'StoreTag' | 'TipTag'. Per-user rate cap not requested (possible later). Rewrite branch (Quarkus/CDK) must port the new Lambda as a REST endpoint; also e2e mock (src/testing/e2e-mock) needs a createTag mock.

### Q13 — Where merge/force-delete run (revisits Q4)
- Asked: Server-side Lambda vs client-side loop, now that a Lambda is being added for createTag.
- Captured: Server-side. `mergeTags` / force-delete mutations (Admin only): scan Stores/Tips (incl. soft-deleted) + MaterialMapping, re-point/strip, delete source LAST so failures are retryable, write audit entry with counts. Supersedes Q4's "client-side".
- Flags: Usage counts for the dialogs (Q9) also need a server query (or reuse list scans) -> e.g. `tagUsage(type, tagId)`. Lambda needs DynamoDB scan permissions on Store/Tip/MaterialMapping tables; timeout/batching if catalogue grows. Survivor field edits (name/color/category, Q7) apply in the same mutation so the merge is one operation.

### Q14 — Create timing
- Asked: Create immediately on selection vs on submit of the shop/tip.
- Captured: On submit. Picker holds pending "new" chips (name only, no id); createTag runs per pending name when the item is saved, then resulting ids are merged into tagIds. No orphan tags from abandoned forms.
- Flags: If createTag succeeds but the item save fails, tag is orphaned (acceptable, admin cleanup). If a pending name slug-matches an existing tag by submit time, createTag returns the existing one (Q3). Order: createTag calls first, then item save.

### Q15 — Picker scope
- Asked: Which forms get create-in-picker.
- Captured: Shop add + edit, Tip add wizard + edit. NOT list filter bars.
- Flags: `TagSelector.vue` is typed to StoreTag and shared; needs a `creatable` prop + tag type (store|tip) rather than forking. Tip surfaces: TipAddWizard, TipEditorCard, tips/views/[id]/edit.vue; Store: stores/views/add.vue, [id]/edit.vue.

### Q16 — Who manages tags
- Asked: Admin only vs Admin + Moderator.
- Captured: Admin and Moderator.
- Flags: Tag models + merge/force-delete/usage Lambdas must authorize both groups. Moderators can read AuditLog but not write it directly (fine, goes via logAuditEvent). CASL ability for the tag admin pages/subject needs Moderator access. Dialogs' force-delete is a heavier action for moderators, user accepted.

### Q17 — Abuse cap
- Asked: cap per user/day, max per item, or none.
- Captured: No cap for now.
- Flags: none

### Q18 — Stale tag ids after merge/delete (backstop topic)
- Asked: Strip unknown ids on save, leave dangling + filter on read, or redirect map.
- Captured: Strip unknown ids on save (reload tag list at submit, drop ids that no longer exist). Accepted edge case: a tag merged while a form is open is lost from that one item.
- Flags: Untouched backstop topics (user did not select): translations of tag names, seed/e2e mock/rest-sync port. Those are build-time follow-through, noted below.

## Open flags (pending input)
(none)
