# Hide a store screenshot: Brainstorm / Discovery Notes
Date: 2026-12-16 · Goal: decide how an admin/moderator hides a store's website screenshot (todo.md: "Add a admin/mod method to hide a store screenshot"), and whether it is the "simple fix" it looks like.

## Summary / key decisions
- Purpose: ALL cases (bad content, bad capture, owner/legal request) -> one mechanism; because bad content and legal requests are in scope, hiding in the UI alone is not enough: the file must become unreachable too (public `screenshots/*` read).
- UI: store page '...' menu entry (no keyboard action). Also a new store report reason "screenshot" in the existing report dialog.
- Owner: sees a banner with the reason on their own store page (no notification).
- Reasons: inappropriate | bad_capture | requested (same list in the menu dialog and when confirming a screenshot report; confirm also allows "nothing").
- Reason: required, picked from a list (stored with the flag and in the audit log).
- Who: Moderator + Admin, hide and unhide.
- Sticky: a Store flag blocks all captures until staff unhide (unhide -> fresh capture).
- File: deleted by a Lambda (not moved/kept); screenshotKey cleared.

- Answer to "simple fix?": NO. Touches schema (new Store fields + 2 mutations + 1 report reason), the Lambda (delete, CDN purge, block captures), the generic Feedback engine (new reason + confirm options in frontend, backend adapter and mock), store page menu/dialog/banner, NL+EN copy, unit/e2e tests, sandbox deploy by the user and rest-sync. Roughly 15-20 files.
- CDN: delete must also purge CloudFront (`/screenshots/<storeId>.jpg`), as the featured Lambdas do.
- Logic: extend the `store-screenshot` Lambda with hide/show; capture paths refuse while hidden.

## Facts from the code (2026-12-16)
- Screenshots are taken by the `store-screenshot` Lambda (Store table stream INSERT + feedback Lambda when a suggested website is accepted): S3 `screenshots/<storeId>.jpg`, `Store.screenshotKey` on success, `Store.screenshotFailedAt` on failure.
- Shown by `StoreGridItem`, `StoreListItem`, `StoreWebsitePreview` and the store detail page; the detail menu already has "retake screenshot" (`canRetakeScreenshot`, needs a store `url`).

## Q&A log
### Q1 — Purpose
- Asked: which situation is this solving (bad content / bad capture / owner or legal request / all)?
- Captured: **All of these.** One mechanism for every case.
- Flags: none

### Q2 — What happens to the file
- Asked: delete / move to a private prefix / keep and only flag?
- Captured: **Delete it.** A Lambda deletes `screenshots/<storeId>.jpg` and clears `screenshotKey`. Moderators cannot delete in S3 themselves (storage rule: only Admin writes/deletes `screenshots/*`), so the delete runs server-side. No evidence copy kept. Unhiding = a new capture.
- Flags: none

### Q3 — Stickiness
- Asked: when may a new screenshot appear after hiding (only on unhide / also on website change / retake brings it back)?
- Captured: **Only when staff unhide.** A flag on the Store blocks EVERY capture (manual retake and the automatic one after an accepted website change). Unhide clears the flag and takes a new capture.
- Flags: none

### Q4 — Who
- Asked: Moderators+Admins / Admins only / hide both, unhide Admin only?
- Captured: **Moderators and Admins** for both hide and unhide (same as `retakeStoreScreenshot`).
- Flags: none

### Q5 — Reason
- Asked: no reason (audit only) / optional staff note / reason picked from a list?
- Captured: **Reason picked from a list** (bad content / bad capture / owner or legal request, exact values still to settle). Follows the unpublish-with-reason pattern: needs NL + EN copy (user must approve wording, per project rules), UI and tests.
- Flags: exact reason list + wording -> user

### Q6 — Owner visibility
- Asked: staff only / owner sees a note on their store page / owner gets a notification too?
- Captured: **Owner sees a note on their store page** (banner with the reason, like the unpublished one). No notification. The note shows to the owner and staff only, never visitors.
- Flags: banner copy NL + EN -> user

### Q7 — Where in the UI
- Asked: store page menu + keyboard action / also admin list / only from reports queue?
- Captured: **Store page "..." menu entry (hide / show again) with a reason dialog, NO keyboard action** (user: "Store page (no keyboard)"). PLUS: **people can report the screenshot** from the existing report action on the store page (a new report reason, handled by the generic Feedback engine).
- Flags: how confirming such a report works -> Q8

### Q8 — Reason list and report confirm
- Asked: 3 reasons / 2 reasons / reports hide automatically?
- Captured: **3 reasons, confirm picks one:** `inappropriate` (bad content), `bad_capture` (cookie banner, error page, wrong site), `requested` (owner or legal request). Confirming a `screenshot` report offers exactly these as the hide reason plus "nothing"; the store-page menu entry uses the same list.
- Flags: NL + EN wording of the reasons, the report reason, the banner and the menu entries -> user approval before building

### Q9 — CDN cache (answered from the code, not asked)
- Facts: production serves images through CloudFront (`cdn.cosplayresources.nl`, `getAssetUrl`). Deleting the S3 object alone leaves the image cached at the edge. The featured Lambdas already purge CDN paths (`CDN_DISTRIBUTION_ID` env + `cloudfront:CreateInvalidation`, wired in `amplify/backend.ts`).
- Captured (proposed default): hide also invalidates `/screenshots/<storeId>.jpg`, wired the same way for the store-screenshot Lambda.
- Flags: none

### Q10 — Where the logic runs (proposed default, not asked)
- Extend the existing `store-screenshot` Lambda (already has bucket + Store table access and the AppSync mutation `retakeStoreScreenshot`, Moderator + Admin) with `hideStoreScreenshot` / `showStoreScreenshot`; add S3 delete + CDN invalidate; the capture paths (stream INSERT, retake, accepted website change) refuse while the flag is set. New Store fields (field additions only, no key/index change): hidden-at, hidden-reason, hidden-by (audited, not in `AUDIT_SYSTEM_FIELDS`).

### Q11 — Wording: "remove", not "hide"
- Asked: approve the NL/EN wording draft (hide / show again)?
- Captured: user: "Maybe rather than hiding, make it explicit that we're removing it." -> copy says REMOVE (the file IS deleted); the way back is "Allow screenshot again" (clears the flag; a new capture is taken). Code names follow: `screenshotRemovedAt` / `screenshotRemovedReason` / `screenshotRemovedBy`, mutations `removeStoreScreenshot` / `allowStoreScreenshot`.
- Flags: none. **Redrafted wording APPROVED** (menu "Remove screenshot" / "Allow screenshot again"; reasons Inappropriate content / Bad capture / Requested by the owner or legally; banner and toasts as drafted).

## Open flags (pending input)

## Built (2026-12-16)
- Backend: `Store.screenshotRemovedAt` / `screenshotRemovedReason` (+ `lastModifiedBy` as the audited actor; no separate `removedBy` field), mutations `removeStoreScreenshot` / `allowStoreScreenshot`, `store-screenshot` Lambda deletes the file, purges the CDN and blocks captures; feedback adapter: report reason `screenshot`, confirm options = the three removal reasons, `{operation: 'purge'}` invoke; `publicRead` strips the reason for visitors.
- Frontend: store page menu (Remove screenshot / Allow screenshot again), reason dialog, owner + staff notice, confirm options for a `screenshot` report; NL + EN copy; no keyboard action.
- Tests: `screenshot.test.ts` (15), `reports.test.ts` (131 incl. screenshot report), `tests/e2e/mock-store-screenshot.spec.ts` (4), unit suites (1452).
- Wording: the two failure toasts ("Removing the screenshot failed" / "Allowing the screenshot again failed") and the confirm-option labels ("Remove the screenshot: ...") were APPROVED by the user (2026-12-16), NL + EN.
- User steps: sandbox deploy (`npx ampx sandbox`), commit, then `rest-sync`.
