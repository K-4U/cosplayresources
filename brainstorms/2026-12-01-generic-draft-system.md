# Generic draft / working-copy system (tips, stores, extensible): Brainstorm / Discovery Notes
Date: 2026-12-01 · Goal: Turn the 28 Nov tip draft-vs-published design into a modular, base-class-driven system that also covers stores and can be extended to other entities (news, profile, ...) without redoing the plumbing.

Base document: `brainstorms/2026-11-28-tip-draft-vs-published-editing.md` (Q1-Q9 + wizard addition + 29 Nov privacy addition). Everything there stands unless changed below.

## Facts from the code (found 2026-12-01)
- `Store` has NO `published` field and no draft concept: add/edit write straight to the row. `Tip` has `published`. `NewsItem` has `published` and a required `title`.
- `Tip`, `Store`, `NewsItem` all carry `allow.publicApiKey().to(['read'])` on every row/field. A draft field on these models would be publicly readable unless field-level auth is added (and models with `.required()` fields, like NewsItem.title, then need field-level auth on every required field).
- `useTipEditor` is tip-specific (form state, persist, publish, image cleanup, autosave watcher all inline). `useAutoSave` is generic but has no flush/pagehide support. `useUnsavedChangesGuard` is a two-way (stay/leave) guard.
- Q1 of the 28 Nov brainstorm (never-published tips keep autosaving into the tip row) is in tension with the 29 Nov addition (unpublished must be private at the API level): a published=false row is still publicly readable.

## Summary / key decisions
- Storage: ONE generic owner-only `Draft` model holds ALL drafts, including never-published items. No public read. The live row (Tip, Store, ...) is created on first publish. Supersedes Q1 and Q2 of the 28 Nov brainstorm. (Q1)

## Q&A log
### Q1 — Where drafts are stored
- Asked: draft JSON field per model (28 Nov Q2), generic Draft model for published items only, or one generic Draft model for everything?
- Captured: **One generic Draft model, all drafts (recommended option).** `Draft` = entityType, entityId, JSON payload, updatedAt, owner; no publicApiKey read. Never-published tips/stores/news live only as a Draft until the first publish creates the live row. This replaces 28 Nov Q1 (never-published autosave into the tip row) and Q2 (draft field on Tip) and delivers the 29 Nov API-privacy requirement. New entities need no schema change.
- Consequences to settle: migration of existing unpublished tips/news rows; how the edit URL/id works before a live row exists; how Moderator/Admin read others' drafts; what stores mean by "draft" since Store has no `published` flag.
- Flags: schema change -> owner runs sandbox; port to rewrite branch (rest-sync).

### Q2 — What drafts mean for stores
- Asked: same as tips (live row = published, no flag) / only edits get a draft / same as tips plus a `published` flag on Store.
- Captured: **Same as tips, plus a `published` flag on Store** (owner chose the third option, not the recommended one). New stores are drafts until Publish; edits of a published store use a working copy; Store gets `published: boolean`.
- Tension noted: a `published` flag on a publicly readable row means a once-published, later-unpublished store is still API-readable. Follow-up Q3 clarifies what the flag is for.
- Flags: Store schema change (`published`) + migration: existing stores must be set to `published = true`.

### Q3 — What the `published` flag is for
- Asked: unpublish only / unpublish + close the API gap / flag also used for brand-new items.
- Captured: **Unpublish only.** Never-published items exist only as a Draft (Q1), so a live row is always or was once public. `published` on the live row exists only so an item can be taken offline ('Terug naar concept zetten') while keeping its comments, votes and favourites. App hides unpublished rows; the API can still return them. **Accepted known gap** (content was public before). Update the `it.todo` tests in `tests/unit/schema-auth.test.ts` accordingly: never-published content is now private, once-published-then-unpublished is a documented exception.
- Flags: none

### Q4 — Scope of this build
- Asked: tips + stores only / tips + stores + news / tips only.
- Captured: **Tips + stores + news** (owner chose the wider option). Generic core first, then three entity configs. News is admin-only (Moderator/Admin, no owner rule, required `title`), so its auth path for Drafts differs from owner-based tips/stores: Drafts must be readable/writable by the creator AND Moderator/Admin.
- Consequences: news e2e coverage; closes the news half of the API-privacy gap for new content.
- Flags: none

### Q5 — Migration of existing unpublished rows
- Asked: one-off script / lazy conversion in the editor / no migration.
- Captured: **No migration, there is no real data.** Existing `published=false` Tip/NewsItem rows are not converted (may be deleted or left).
- Decided by me, no question needed: the Store `published` flag treats `null/undefined` as published (`published !== false`), so existing stores keep showing without a data change. Tips/news keep the current meaning (only `published === true` is visible).
- Flags: none

### Q6 — Shape of the extensible core
- Asked: definition object + base composable / real TypeScript base class / both.
- Captured: **Real TypeScript base class** (owner chose it over my recommendation, wants literal inheritance). An abstract `DraftEntity<TPayload, TRecord>` base class holds the shared logic (load draft/live, diff, save, publish, discard, unpublish, asset cleanup); `TipDraft`, `StoreDraft`, `NewsDraft` extend it and implement the abstract parts (model name, payload mapping, publish validation, asset collection, labels, routes). A thin `useDraftEditor(instance)` composable adapts it to Vue (refs, lifecycle, autosave timer, leave guard). Repo rule "never Options API" is unaffected (classes are not Vue components).
- Design notes: class state that the UI reads must be Vue refs created inside the class (or via the adapter); no Vue lifecycle hooks inside the class.
- Flags: none

### Fact found while grilling (no question needed)
- The `store-screenshot` Lambda is triggered by the Store DynamoDB stream. A store draft therefore has no screenshot until Publish writes the live row (insert) or a published edit changes the url (modify). The store editor must not show/expect a screenshot for drafts. Draft assets for stores = none (screenshotKey is Lambda-owned and never part of the draft payload).

### Q7 — Finding unfinished items (partial answer, follow-up Q8)
- Asked: generic 'My drafts' list / only banner + edit page / drafts list plus badges in existing lists.
- Owner asked what the story behind 28 Nov "no list badges" was. Answer given: it meant a "Draft changes" badge on PUBLISHED items in My Tips/admin lists; the notes record only that it was not chosen, no reason. Current behaviour found in code: the My Tips quick filter shows the owner's own unpublished tips next to published ones with a Draft look (`views/index.vue:225`, `useTipList.ts` restrictToPublished=false); admin tip list and admin news list show Draft/Published status; stores show nothing.
- Captured: **Keep the current behaviour** (own never-published items still appear in My Tips and the admin lists, now sourced from Draft) **AND add a "My drafts" view** listing all your drafts across stores and tips, **without any filtering**.
- Flags: details settled in Q8.

### Q8 — "My drafts" contents and location
- Asked: all drafts own-only one page / never-published only / plus a 'Changes' badge in My Tips.
- Captured: **All drafts, own only, one page (recommended).** `/drafts` linked from the user menu. Lists every Draft you own, tips and stores together (plus news for moderators/admins who own news drafts), newest first, NO filters or sort. Rows: 'New' (never published) and 'Changes' (unpublished changes on a published item), each linking to its edit page. The generic `DraftList` reads Drafts and each entity config supplies row title + edit route + icon. My Tips keeps showing own never-published tips as today (merged from Draft); NO badge on published items in lists (28 Nov decision kept).
- Flags: new route needs a menu entry in BOTH the top bar and mobile drawer (nav rule in frontend.instructions.md); strings en + nl.

### Q9 — Where to build
- Asked: new worktree branch off main / new branch in this checkout / stay on main.
- Captured: **New branch in this checkout** (owner chose it over the worktree). Branch off main here; the uncommitted `package-lock.json` change and untracked files come along. The lockfile hook keeps firing (lockfile out of sync with package.json, pre-existing): it is NOT part of this work and must not be hand-fixed (`just fix-lockfile` is the owner's call). Claude never commits.
- Flags: owner decides when to run `just fix-lockfile`.

## Final decisions recap (2026-12-01)
- Core: abstract `DraftEntity<TPayload, TRecord>` class + thin `useDraftEditor` Vue adapter; `TipDraft`, `StoreDraft`, `NewsDraft` extend it. New entity = one subclass + registration.
- Storage: one generic owner-only `Draft` model (no public read), all drafts incl. never-published; live row created on first publish with the same id (client-generated). Auth: owner + Moderator + Admin. News (no owner rule): creator + Moderator + Admin.
- `published` flag on live rows (Tip, NewsItem exist; Store new, null = published) is for unpublish only; API gap for once-published-then-unpublished rows accepted.
- No migration (no real data).
- Scope: tips + stores + news. `/drafts` page (own only, no filters). My Tips keeps own never-published tips. No list badges on published items.
- From 28 Nov, unchanged: three-way leave dialog (Keep draft / Keep editing / Discard+confirm) only when draft differs; flush autosave on pagehide; persistent inline error + Retry; no autosave on open; images deleted only on Publish, Discard removes only draft-added images; 'Concept opslaan' hidden on published items, 'Wijzigingen publiceren' disabled when identical, explicit 'Terug naar concept zetten'; edit page opens the draft with a notice; detail-page banner for owner/moderators/admins; wizard leave warning; last write wins, no conflict check; Dutch first.

### Late decisions while building (no question needed, flag if you disagree)
- `Draft.isNew` (boolean) is stored on the row so lists can tell "New" (never published) from "Changes" in one query.
- Draft `owner` stays the item's author, so a moderator editing someone's tip keeps the draft in the author's "My drafts".
- Stores: an empty `published` counts as published (`published !== false`); lists filter `published ne false`; "My Stores" keeps showing own offline stores.
- Store edits that blank an optional field (price range, shipping time, favicon) now clear it on publish (before, a blank value silently kept the old one).
- Deleting a tip/store/news item from its detail or admin list now goes through the entity, so a leftover draft and the item's uploaded images are removed too.
- `useUnsavedChangesGuard` moved from `modules/featured` to `src/composables` (shared by featured photos and the add-tip wizard).
- News detail still shows an unpublished (taken offline) item to anyone with the link: that is the separate 29 Nov fix branch, not this build.

## Implementation status (2026-12-01)
- Done: `Draft` model + auth (+ `Store.published`), `DraftEntity` base class + `useDraftSession`, `TipDraft` / `StoreDraft` / `NewsDraft`, shared UI, editors, detail banners, My Tips / My Stores / admin lists, `/drafts` page + user-menu entry, add-tip wizard leave warning, schema-auth tests, `DraftEntity` unit tests, e2e `journey-drafts.spec.ts`.
- Owner to do: `npx ampx sandbox` (schema change), review the Dutch/English wording (drafts.*, tips.wizard.leave.*), run `just fix-lockfile` (pre-existing lockfile drift), then commit and run the `rest-sync` agent.

## Open flags (pending input)
- Owner: review wording of `drafts.*` and `tips.wizard.leave.*` (en + nl).
- Owner: run `npx ampx sandbox` after the schema change; port to Quarkus branch (rest-sync).
