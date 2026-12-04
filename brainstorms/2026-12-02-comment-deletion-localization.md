# Comment deletion: localization + soft delete: Brainstorm / Discovery Notes
Date: 2026-12-02 · Goal: Fix English delete popup for Dutch users; make comment deletion soft (shown as [deleted] in list). Surface caveats the user hasn't considered.

## Findings from code (pre-interview)
- Delete flow lives in `src/modules/comments/components/CommentThread.vue` (`deleteComment()`), popup = `ConfirmDialog` with `t('comments.deleteConfirm')`.
- Root cause of English popup: `src/locales/nl.json` `comments` block only has ~13 keys; it is missing `deleteConfirm`, `deletedMarker`, `deletedPlaceholder`, `reply`, `quote`, `deleteSuccess`, etc. (all exist in `en.json`). vue-i18n falls back to English.
- Soft delete ALREADY exists, but only when the comment has replies (`content: ''`, `deleted: true`). Leaf comments are hard-deleted (`Comment.delete`) and vanish from the tree.
- `Comment` model (`amplify/data/resource.ts`): `deleted: boolean`, `owner`, `parentCommentId`; owner auth, Moderator CRUD, Admin.
- Deleted UI already renders `[deleted]` marker + `[This comment was deleted]` placeholder.
- Confirm text says "This cannot be undone."

## Summary / key decisions
1. **Root cause of English popup:** nl.json lacks 41 keys (14 in `comments`). Fix: translate all 41 + vitest en/nl key-parity test.
2. **Always soft-delete** (leaf comments too). No hard delete, no hard-delete path for mods.
3. **Server-side `deleteComment` mutation (Lambda, via `defineModule`)**: authz (owner/Moderator/Admin), reads real author + full text from the row, writes AuditLog first (abort + Sentry on failure; all errors go to Sentry), then wipes `content`/`owner`/`commentType`, sets `deleted: true`. Raw `delete` disabled on Comment; clients can't set `deleted`/`owner` directly.
4. **AuditLog:** new indexed `targetUserId` (original author), full original text (no 500-char truncation for this), optional `reason`.
5. **Optional reason** in the confirm dialog when a moderator deletes someone else's comment.
6. **Public UI:** generic `[deleted]`/`[verwijderd]` for everyone. **Moderators/Admins inline:** original author, who deleted + when (+ reason), original text collapsed.
7. **Mod-only section on public profile:** a user's deleted comments from AuditLog by `targetUserId`.
8. **Counts exclude deleted:** news/tip/store list counts, `CommentSection.totalComments`, `CommentsDashboardCard` filter.
9. No production data -> no migration/backfill. Also port to the rewrite branch (rest-sync) + e2e mock `deleteComment`.

## Q&A log
### Q1 — Soft-delete scope
- Asked: soft-delete only comments with replies (today), always, or soft for authors / hard for mods?
- Captured: **Always soft-delete (recommended option chosen).** Leaf comments must also stay in the list as [deleted].
- Flags: none

### Q2 — What soft delete wipes (privacy)
- Asked: wipe content only / content+owner+type / keep content stored but hidden.
- Captured: **Wipe content + owner + commentType**, "but definitely add this to audit log and somewhere in a profile for moderators to see? So that we can see if a person has been a bad apple."
- Code facts raised: dashboard card `CommentsDashboardCard.vue` doesn't filter `deleted`; comment counts (news/tips/stores lists, `CommentSection.totalComments`) include deleted rows; profile section already filters `deleted ne true`.
- Flags: audit log must capture original owner (target user) — check current schema; need moderator-facing profile view (new feature, scope TBD).

### Q3 — How the audit log records the original author
- Asked: add indexed `targetUserId` / reuse entityLabel / field-level auth on owner.
- Captured: **Add indexed `targetUserId` to AuditLog** (+ secondary index, written by `logAuditEvent` custom mutation).
- Code facts: AuditLog today = actorId (the deleter), entityType, entityId, entityLabel, action, field, oldValue, newValue; Moderator read, Admin full. `useAuditLog.log()` swallows errors (non-fatal).
- Implications: schema change in `amplify/data/resource.ts` + `logAuditEvent` handler + `AuditEntry` type; must be ported to rewrite branch (rest-sync rule); existing audit rows have no targetUserId.
- Flags: audit-write failure semantics (ordering vs wipe) still to decide.

### Q4 — Audit write failure semantics
- Asked: abort delete if audit write fails vs delete anyway vs retry once.
- Captured: **Audit first, abort delete on failure.** Always report failures to Sentry — "this should be a given for any kind of error" (general rule: never swallow errors silently).
- Implications: `useAuditLog.log()` currently swallows errors; this delete path needs a strict variant that throws (don't change behaviour of other callers unless asked). Order: audit write (author + full original content) -> then wipe row. If the wipe fails after audit succeeded, the audit says soft_delete happened though it didn't (consider logging order/compensation).
- Flags: none

### Q5 — Comment counts
- Asked: should deleted comments count in list counts / thread header?
- Captured: **Exclude deleted** everywhere: news/tips/stores list counts, `CommentSection.totalComments`, and `CommentsDashboardCard` "recent comments" must filter `deleted`.
- Flags: none

### Q6 — Existing data / migration
- Asked: leave / backfill script / backfill audit log.
- Captured: **No production data exists; never keep production/migration in mind.** No backfill, no migration, schema changes are free.
- Flags: none

### Q7 — Moderator view of deleted comments
- Asked: public-profile mod section / audit-log filter only / both.
- Captured: **Mod-only section on public profile** (`/profile/@username`), visible to Moderator/Admin only; lists deleted comments (original text, location, when, who deleted) from AuditLog by `targetUserId`.
- Note: asked Q6 needlessly — memory [[feedback-no-legacy-and-full-unification]] already says site is not live, don't ask about legacy/prod data.
- Flags: details TBD: shown to the user themselves? who-deleted (author vs mod) distinction in placeholder?

### Q8 — Placeholder detail
- Asked: same text for everyone / author-vs-mod distinction publicly / mods see extra detail inline.
- Captured: **Public text stays generic; moderators see extra detail inline in the thread** (via audit-log lookup).
- Implications: AuditLog indexes are entityType / actorId / entityId — inline lookup = one query per deleted comment (`entityId`), or a per-thread batch; N+1 risk on threads with many deletions; must only fire for Moderator/Admin (CASL `read` AuditLog).
- Flags: exactly which details mods see inline (deleter, original author, original text?) — next question.

### Q9 — Mod inline detail
- Asked: which details moderators see inline on a deleted comment.
- Captured: **Original author, who deleted it (+ when), original text collapsed ("show original")**. No separate link to the profile section (author name itself links to profile).
- Implications: audit `oldValue` currently truncated to 500 chars in `CommentThread` — must store the full text for this to be meaningful (or accept truncation).
- Flags: truncation decision.

### Q9b — Trust problem found in audit pipeline (before Q10)
- `logAuditEvent` mutation is `allow.authenticated()`: ANY signed-in user can write arbitrary audit rows. With `targetUserId` that means a user can forge "deleted comment by X" entries to frame someone — unacceptable for a bad-apple record.
- Handler (`amplify/functions/log-audit-event/handler.ts`) writes straight to DynamoDB and server-side truncates old/newValue to 500 chars (so client-side truncation is moot).
- Today's delete is two client calls (`Comment.update/delete` then audit log); an owner can call `Comment.update` directly and skip audit entirely. `Comment.owner` is a plain field (owner can reassign it).
- Precedent in repo: `FeaturedCosplay` uses `.disableOperations(['delete'])` + custom mutation `removeFeaturedCosplay` (Lambda).
- Flags: decide client-side vs server-side delete (Q10).

### Q10 — Delete path: client vs server
- Asked: server-side mutation / lock down logAuditEvent / keep as is.
- Captured: **Server-side `deleteComment` mutation (Lambda)**, atomic audit + wipe. Lambda: checks caller is owner/Moderator/Admin; reads real author + full text from the row; writes AuditLog (with `targetUserId`); wipes `content`/`owner`/`commentType`, sets `deleted: true`. Raw `delete` disabled on Comment; clients can no longer set `deleted`/`owner` directly (field-level auth). Failures -> Sentry (use `withSentry`).
- Implications: new function module via `defineModule()`; env vars/IAM grants for Comment + AuditLog tables in `postInit`; owner-field auth pitfalls (field-level auth requires all `.required()` fields covered — Comment has none); unit tests for schema auth (`npm run test:unit`); e2e mock needs `deleteComment`; port everything to the rewrite branch; `logAuditEvent` itself stays forgeable for other entity types (out of scope unless asked).
- Flags: whether the other 'logAuditEvent' forgeability should be fixed too (out of scope?).

### Q11 — i18n scope
- Asked: 14 comment keys only / all 41 / all 41 + parity test.
- Captured: **Translate all 41 missing nl keys + add a unit test (vitest) failing on en/nl key mismatch.** New keys for this feature (mod inline detail, mod profile section, deleted marker "[verwijderd]", audit action labels) must be added to both locales from the start.
- Flags: none

### Q12 — Moderator reason
- Asked: no reason / optional reason for mods / required reason.
- Captured: **Optional reason when a moderator deletes another user's comment**; field in the confirm dialog only for that case; stored on the audit entry; shown in mod profile section + inline mod detail.
- Implications: `deleteComment` mutation takes optional `reason`; AuditLog needs somewhere for it (e.g. `newValue` or a new `reason` field — decide at build time, prefer explicit `reason`); ConfirmDialog needs a slot/extra content (currently message-only); max length; nl+en strings.
- Flags: none

## Open flags (pending input)
- `logAuditEvent` is skippable and its CONTENT (entityId/action/old/newValue) is client-supplied for other entity types (Store/Tip/etc.). Correction: the ACTOR is not forgeable (handler reads it from the AppSync identity). User wants this non-forgeable ("much rather this not be forgeable") and asked about a DB hook / AWS-side option.
  - Verified (AWS docs): DynamoDB stream records carry keys, old/new image, timestamp, but NO caller identity (`userIdentity` is only set for TTL deletes). So a stream Lambda gives an unskippable, unfakeable WHAT/WHEN but not WHO.
  - Repo precedent: `amplify/functions/store-screenshot/resource.ts` already turns on `NEW_AND_OLD_IMAGES` on the Store table and wires an `EventSourceMapping` Lambda.
  - Unverified (my knowledge, not checked in docs): CloudTrail DynamoDB data events would show AppSync's data-source role, not the end user.
  - Options: (A) stream Lambda per model table writing AuditLog; (B) server-side mutations for all writes (full actor + atomic, like deleteComment/removeFeaturedCosplay, but big change); (C) A + keep the client call purely for actor attribution and flag stream changes with no matching attribution as "unattributed".
  - AppSync facts (verified in docs): resolvers see caller identity (sub/username/groups/claims) for Cognito auth; `a.handler.custom` supports JS resolvers on DynamoDB data sources (could transact item + audit row). NOT verified: any documented way to hook the generated model resolvers.
  - **DECIDED (Q13): leave Store/Tip/NewsItem/etc. audit logging as is.** Known limitation: client-side audit can be skipped / content faked by whoever can write the row (in practice moderators/admins editing others' content). Revisit with stream + attribution (option C) if it ever matters. Comments are covered by the server-side `deleteComment` mutation.
- GDPR erasure: audit log retains deleted text + author indefinitely. Retention policy? -> user (not asked; mention in recap).

## Built (2026-12-02)
- Mutation is named `softDeleteComment` (not `deleteComment`: avoids clashing with the model's generated delete). Lambda `amplify/functions/soft-delete-comment/`.
- Deviation from Q4 wording: instead of "audit first, then wipe" it is ONE DynamoDB transaction (audit Put + comment Update), which is stronger: both happen or neither does. Failures are thrown (client sees an error, `withSentry` reports to Sentry).
- AuditLog gained `targetUserId` (indexed), `reason`, `entityPath`. Comment: raw delete disabled; `deleted`/`owner` read-only fields for clients.
- Needs sandbox verification (not runnable here: `npx ampx sandbox` is user-only): field-level auth on `owner`/`deleted` still lets Amplify auto-populate `owner` on create; `listAuditLogByEntityId` / `listAuditLogByTargetUserId` query names; Moderator read of AuditLog by index.
- Not changed (decided Q13): `logAuditEvent` for other entity types.
- Open: audit-log retention / GDPR erasure of deleted text + author.
