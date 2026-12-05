# Spec: reports and suggested edits on stores

> **Superseded in naming (2026-12-05):** reports and suggested edits were made module-agnostic afterwards (`Report` and `Suggestion` keyed by `targetModule` + `targetId`, the `feedback` Lambda, the `Feedback` module). Where this spec says `StoreReport`, `StoreSuggestion`, `store-reports`, `reportStore` or `suggestStoreEdit`, read the generic names in `brainstorms/2026-12-05-generic-feedback-design.md`. The behaviour described here is unchanged.

Date: 2026-12-04 · Status: draft for review · Source: `brainstorms/2026-12-04-store-reports-and-suggested-edits.md` (Q-numbers below refer to it)

Not live yet: no backfill, no legacy handling, no migration (CLAUDE.md). Nothing here is committed or deployed by Claude: the user commits, runs `npx ampx sandbox` after the schema change, then the `rest-sync` agent.

## 0. Prerequisites (separate projects, built first)

1. **Notification system** (Q12): DONE and merged. This feature produces notifications through `notify()` / `markHandled()` (`amplify/shared/notify.ts`, types declared in `src/modules/stores/notifications.ts`), see section 6.
2. **User ban system** (Q18): does not exist yet. This feature calls one shared helper, `mayContribute(sub)`, in the Lambda; it is a stub that always returns `true` until the ban project exists.
3. **Refactor of today's shop review** (Q23): the `Location` module/subject was already removed; the page and composable are replaced by the generic review queue, see section 7.

## 1. Goals and non-goals

**Goals**
- A signed-in person can report a store (closed, duplicate, scam, website down, other) and suggest a change to ONE field (Q1, Q2, Q6).
- The store's owner OR any Moderator/Admin decides, whoever acts first (Q3). Moderators have one queue for all store items (Q11, Q24).
- An accepted suggestion goes live at once and never silently overwrites the owner's own draft (Q5, Q14).
- The owner sees WHY a store was taken offline (Q11, Q13).

**Non-goals (decided)**
- Guests cannot report or suggest (Q2).
- No "my submissions" page (Q16), no notification system here (Q12), no ban system here (Q18).
- No hard server-side vote freeze: `Vote` is client-written, so a closed store's voting is frozen in the UI only (Q19).
- Suggesting several fields at once, pre-filled whole-form suggestions, and bulk actions are out.

## 2. Data model (`amplify/data/resource.ts`)

### 2.1 New fields on `Store`
`closedAt`, `websiteDownAt` (ISO strings, nullable), `unpublishedReason` (enum code), `unpublishedNote` (max 300), `unpublishedAt`. Written ONLY by the Lambda (and cleared on republish / reopen / website accept). Raw `update` on `Store` stays owner/staff. Field-level auth to make these read-only was tried and removed: a Store is created with an explicit `id`, and with any field-level rule the generated create resolver refuses `id` for a plain owner ("Unauthorized on [id]"). The fields are plain; owners can already set `published` on their own store, so little is lost.

Reasons (`UNPUBLISH_REASONS`): `duplicate | scam | not_a_store | other` (Q9, Q13). An owner unpublishing their own store sets none and gets no banner.

### 2.2 `StoreReport`
`storeId`, `reason` (`closed | duplicate | scam | website_dead | other`), `duplicateOfStoreId?`, `note?` (max 300), `status` (`open | confirmed | dismissed`), `decidedBy`, `decidedAt`, `decisionNote?`, `owner` (the reporter). A user may have several open reports per store (Q17).

### 2.3 `StoreSuggestion`
`storeId`, `field` (`name | description | url | priceRange | shippingTime | shipFrom | paymentMethods | languages | tags`, from one shared list `SUGGESTIBLE_FIELDS`), `proposedValue` (JSON, typed per field), `baseValue` (JSON, the live value when made), `note?` (max 300), `status` (`open | accepted | declined`), `declineReason?`, `decidedBy`, `decidedAt`, `owner`. One open suggestion per (user, field, store): a new one replaces the user's old one (Q15). "Outdated" is derived: `baseValue` differs from the live value now.

**Auth for both**: raw create/update/delete DISABLED; read for the author, Moderator and Admin; the store's owner reads through the query `storeFeedback(storeId)` (Amplify auth cannot express "owner of the parent store"; the Lambda checks live `Store.owner` or the `Draft` owner, like `store-locations`). Decided rows stay readable to their author until dismissed (`dismissFeedback`, like `removeSuggestion`) (Q16).

## 3. Lambda `store-reports` (`amplify/functions/store-reports/`)

Same layout as `store-locations`: `reports.ts` pure core (DynamoDB, clock, table names injected), `handler.ts` dispatch on `event.fieldName` (NOT `event.info`), `resource.ts` IAM + env + rate-limit table, `locations`-style tests with a fake DynamoDB, handler-level tests (the shops bug was a handler event-shape miss).

Mutations: `reportStore`, `suggestStoreEdit`, `decideReport(id, decision, note?, unpublishReason?)`, `decideSuggestion(id, decision, declineReason?)`, `reopenStore(storeId)`, `dismissFeedback(id)`; query `storeFeedback(storeId)`; the moderator queue reads through a query `reviewQueue` (Moderator/Admin only). Add every operation to the `OPERATIONS` table of `tests/unit/schema-auth.test.ts`.

- **Ownership/decision**: caller decides when live `Store.owner` or the `Draft` owner equals `sub`, or the identity is Moderator/Admin. First decision wins (conditional write on `status = open`); a second returns `ALREADY_DECIDED`.
- **Submit-time checks**: `mayContribute(sub)`; the store exists and is not deleted; a proposed website goes through the same `normalizeStoreUrl` rules as the editor; a proposed value must differ from the live value; `duplicateOfStoreId` must exist and differ from `storeId`; text lengths.
- **Limits** (Q17, numbers are a starting point): 30 open items per user, 30 sends per user per hour (`hourlyRetryAfter`); no per-store cap. Owners/moderators acting on a store are exempt from the open-item cap.
- **Expected refusals are data** in a result type (`error`: `INVALID_INPUT | STORE_NOT_FOUND | NO_CHANGE | RATE_LIMITED (+retryAfter) | TOO_MANY_OPEN | ALREADY_DECIDED | NOT_ALLOWED`), thrown only for `ForbiddenError`; handled catches use `reportError`.

### 3.1 What deciding does (one DynamoDB transaction + audit row each)
| Decision | Effect |
|---|---|
| report `closed` confirmed | `closedAt` set; store stays published (Q7) |
| report `duplicate` or `scam` confirmed | `published: false` + `unpublishedReason/Note/At` (Q10, Q13); the moderator picker is pre-filled from the reason |
| report `website_dead` confirmed | `websiteDownAt` set; nothing hidden |
| report `other` confirmed | resolved + logged only |
| report dismissed | resolved with an optional note |
| suggestion accepted | live `Store` field updated; see 3.2 |
| `reopenStore` | clears `closedAt` |
| moderator manual unpublish (existing Draft-flow action) | now goes through the Lambda (`unpublishStore`) and requires a reason (same fields) (Q13); an owner unpublishing their own store gives none and the reason fields are cleared |

Note: before this feature, unpublishing was a client-side `published=false` update through the Draft flow, without reason, notification or banner. All store unpublishes now go through the Lambda so a stale banner can never survive; the banner counts only while `published === false`.

A confirmed `duplicate` also notes `duplicateOfStoreId` for the owner's banner.

### 3.2 Applying a suggestion (Q5, Q14, Q20)
1. Write the live `Store` field. `url`: validate, save, clear `websiteDownAt`, then call the existing `store-screenshot` Lambda to re-fetch screenshot + favicon; keep the old images until the new arrive; a failed fetch never blocks the reviewer.
2. Patch the owner's `Draft` payload ONLY if its value for that field still equals `baseValue`/the old live value; otherwise leave it and add the field to a `conflictFields` marker on the Draft so the editor shows "changed by a suggestion, your draft overrides it" (the draft wins on next Publish).
3. Write an `AuditLog` row (`entityType: 'Store'`, `field`, `oldValue`, `newValue`, `actorId`).
4. Trigger a search re-index the same way a publish does (check how `store-locations` / publish does it; the search Lambda reads the tables on cold start).
5. Other open suggestions for that field are not touched; they show "outdated" (Q15).

## 4. Frontend (`src/modules/stores/`)

- **Where it lives**: all in the Stores module (Q23). Components: `StoreReportDialog.vue`, `StoreSuggestEditDialog.vue` (pick one field, then a field-specific input: chips for facts, `TagPicker` for tags, text for name/url, `MarkdownEditor` for description), `StoreFeedbackCard.vue` (owner "N waiting", accept/decline inline), `StoreStatusBanner.vue` (closed / website may be down / unpublished with reason, section 4.2), `StoreSuggestionDiff.vue` (current -> proposed; description uses a diff LIBRARY, Q21), `ReviewRow` shell + per-kind bodies for the queue.
- **Entry points**: a "Report" and a "Suggest a change" action on the detail page (sidebar facts card and action menu); guests get a sign-in prompt (Q2). Own submissions show status on the same page: waiting, then accepted / declined with reason (Q16).
- **Diff library** (Q21): add a DIRECT dependency (candidate `diff`/jsdiff `diffWords`; today only transitive). Verify the API with context7, run `just fix-lockfile`. Marks must not rely on colour alone (underline/strikethrough + visually hidden text).
- **Composables**: `useStoreFeedback` (submit/dismiss/decide), `useReviewQueue` (merges the four sources: shop suggestions, shop flags, store reports, store suggestions, sorted by `createdAt`, kind filter chips; replaces `useLocationModeration`).

### 4.1 Closed store (Q7, Q8, Q19)
- Banner "Closed" on the detail page; pill on cards where shown.
- Hidden from the stores list and site search by default; a "Show closed stores" toggle (list filter, not a URL-less state: put it in the URL like other filters) brings them back. Always shown in My stores, a visitor's own favourites and by direct link. Near-me and shop pills ignore them.
- Voting buttons disabled with a reason; existing votes/score stay; comments stay open.
- Owner/moderator `Reopen` action.

### 4.2 Banners (Q11, Q13)
- `closedAt` -> "This store has closed".
- `websiteDownAt` -> "The website may be down" with a "Suggest the new address" action.
- `published: false` with `unpublishedReason` -> shown to the owner and staff on the detail page AND the editor: translated reason + the moderator's note + (duplicate) the link to the other store. The public simply no longer sees the store.

## 5. Search and mock

- Search Lambda: closed stores excluded unless asked (`includeClosed`), staff rules unchanged; `closedAt` in `documents.py`/`SearchHit` if the hit needs the pill. Update `src/testing/e2e-mock/search.ts` with the same rule.
- Mock backend (`src/testing/e2e-mock/`): add mocks for every new operation, flags for failures, seeds and demo data; log in `tests/e2e/MOCK_CHANGES.md`.

## 6. Notifications (Q12)
Sent from the Lambda with `notify()` (never Vue's `emit`); payloads are ids and codes only, never user text. Types are declared in `src/modules/stores/notifications.ts`:
`unpublished` (owner), `storeReportReceived` / `storeSuggestionReceived` (owner, when the owner is not the author), `storeReportFiled` / `storeSuggestionFiled` (staff queue), `storeReportDecided` / `storeSuggestionDecided` (author), `storeClosed`, `storeReopened`. When an item is decided the matching received/filed notifications are cleared with `markHandled()` (target kinds `storeReport` / `storeSuggestion`). The Lambda is listed in the `allowNotifying` loop of `backend.ts`.

## 7. Permission refactor (Q23)
- Delete `src/modules/locations/`, its entry in `src/modules/index.ts`, the `Location` expectations in `tests/unit/ability.test.ts` / policy-consistency, and `can('admin','Location')` in `src/views/admin/index.vue`.
- `StoreModule.groupActions`: `Moderator: ['create','update','delete','review']` (NOT `admin`: that opens All Stores and Store Tags). Confirm the CASL types accept a custom action name.
- `src/modules/stores/admin/locations.vue` becomes the generic `admin/review.vue` (`action: 'review', subject: 'Store'`, admin card with ONE total pending count): one mixed list (Q24), kind chips, shared accept/decline with reason.
- Lambda groups decide server-side as before, so this is UI gating only.

## 8. Quality checklist
- i18n en + nl (`stores.feedback.*`, reasons, banners); `npm run generate:icons` for new icons; a11y: dialogs with focus return, status via text not colour, diff marks readable by screen readers.
- Telemetry: `trackEvent` with entity/kind/outcome only; never the note, proposed value or an id of a person (Q13).
- Tests: Lambda unit tests incl. handler event shape, first-decision-wins, draft conflict, outdated; `schema-auth` OPERATIONS; ability test for `review`; e2e mock specs: guest sees sign-in, user reports/suggests, owner accepts, moderator queue, closed visibility + toggle, unpublish banner with reason, description diff.
- After the user commits: run the `rest-sync` agent (new Lambda, models, mock).

## 9. Build order
1. Notification project (done). Ban project (own spec, later; `mayContribute` is a stub).
2. Permission refactor (section 7), so the shop review keeps working under the generic `review` action.
3. Store fields + `unpublish` reason (banner, editor banner, reason picker on manual unpublish): useful on its own.
4. `store-reports` Lambda + models + mock.
5. Report and suggest dialogs, owner card, own-status lines.
6. Review queue merge page.
7. Closed handling: banner, list toggle, search rule, vote freeze, reopen.
8. Docs (`backend.instructions.md`, `frontend.instructions.md`), e2e, rest-sync.

## 10. Open items to settle when building
- Exact numbers for the caps (section 3) and whether the queue needs sorting by severity (scam first) and pagination.
- Whether a `closed` and a `website_dead` marker can coexist (proposal: closed wins in the banner).
- `Vote` stays UI-frozen unless votes later move behind a mutation.
- Decided: no field-level auth on the `Store` status fields (see section 2.1).
