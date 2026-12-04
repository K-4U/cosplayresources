# Store reports and suggested edits: Brainstorm / Discovery Notes
Date: 2026-12-04 · Goal: let people who do not own a store tell us it has closed, or suggest an update, without it becoming a burden for them or for moderators.

## Context found in the code (not asked)
- Today only the owner, a Moderator or an Admin can edit a store (`update` on Store is owner-scoped for Users). Everyone else can only vote ("Recommended / Not recommended") and write a comment ("Experiences & Reviews").
- A store has `published` (taken offline = hidden for non-editors), `deletedAt`, a Draft system (owner edits a private working copy, Publish copies it onto the live row).
- Shops (branches) already have a per-shop report: `LocationFlag` (reasons closed / wrong_address / not_a_shop / other), any signed-in user, moderators dismiss or remove. Built 2026-12-04, see `2026-12-04-store-locations-spec.md`.
- Moderators have a review page for shop suggestions and shop reports (`/admin/stores/locations`, CASL action `review` on `Store`).
- Site is not live: no data migration or legacy concerns.

## Summary / key decisions
- Scope: BOTH a report (closed etc.) AND real suggested edits that a moderator/owner can apply (not only free-text). (Q1)
- Who: signed-in users only, like shops (Q2).
- Decider: the store's owner OR any moderator/admin, whoever acts first (Q3).
- Notifications: a notification system is a SEPARATE project that is built FIRST; this feature assumes it exists and only emits events (Q12). The same goes for a user ban system (Q18).
- Applying: an accepted edit goes LIVE at once through a backend function (raw update stays owner-only), and is also patched into the owner's Draft only when the owner has not touched that field; otherwise the draft wins on next Publish and the editor shows a note (Q5, Q14).
- Several suggestions for one field queue up; accepting one makes the others "outdated" (derived from `baseValue`), nothing auto-declines (Q15). Description is reviewed with a word-level diff from a library (Q21). A new website re-fetches screenshot + favicon, keeping the old until the new arrive (Q20).
- Feedback to the author: status on the store page + a notification, no "my submissions" page (Q16).
- Limits: several open reports per store are fine; generous caps only; banning is the real backstop (Q17).
- Storage: new models `StoreReport` and `StoreSuggestion`, written only by a `store-reports` Lambda (Q22).
- Permission: NO `Location` module/subject. Moderator review is a new `review` action on the `Store` subject; ONE admin page with ONE mixed list of everything waiting (shops, reports, suggestions) (Q23, Q24). This forces a refactor of today's `Location` module.
- Closed stores: reopen allowed; comments stay open; voting frozen in the UI only (Votes are client-written) (Q19).
- Suggest UX: pick ONE field, give its new value (small dialog), one field per suggestion (Q6). The user chose this over my recommendation (pre-filled whole form with a diff).
- Fields: ALL of them: facts (price, shipping time, ships from, payment, languages, tags), website address, name AND description (Q4).
- Closed: a confirmed "closed" report makes the store STAY VISIBLE with a "Closed" banner (new status), hidden from search and default lists (Q7). The user chose this over my recommendation (unpublish).
- Closed visibility: hidden from the stores list and site search by default, one "Show closed stores" toggle brings them back; always visible in My stores, a visitor's own favourites and by direct link; near-me and shop pills ignore them (Q8).
- Confirming: closed = Closed banner; duplicate and scam = unpublish; website no longer works = "website may be down" marker, nothing hidden; other = resolve + log only (Q10).
- Handling: on the store (owner card, inline accept/decline) AND one /admin queue for moderators, shared decision component (Q11).
- Any moderator unpublish needs a reason (picked from a list + optional note); the owner is notified (by the notification system) and sees a banner with WHY on the store page and the editor (Q11, Q13).
- Report reasons: closed for good, duplicate of another store (names which), scam / harmful / not a real store, website no longer works, other with a note (Q9).

## Q&A log
### Q1 - Goal / scope
- Asked: what should a non-owner be able to do on a store page? Options: one report button / report + suggest real edits / only closed / comments enough.
- Captured: "Report + suggest actual edits". The user wants people to be able to propose the new value of a field, and also to report a store.
- Flags: none yet. Follow-ups to settle: who may do it (guests?), which fields, who approves (owner vs moderator), how a suggestion is applied (Draft system?), how it relates to the existing shop reports.

### Q2 - Who may report / suggest
- Asked: signed-in only / guests for closed only / guests for everything.
- Captured: signed-in users only (recommendation taken). A guest sees a sign-in prompt.
- Flags: none.

### Q3 - Who decides
- Asked: owner or any moderator / moderators only / owner first then moderators after N days.
- Captured: owner or any moderator, first to act (recommendation taken). Moderators are the backstop for an inactive owner.
- Flags: how an owner is told something is waiting (no email in this app yet: dashboard card? badge on the store?).

### Q4 - Which fields can be suggested
- Asked: multi-select of facts / website address / name / description (recommended: facts + website).
- Captured: not answered; the user instead said: "Should probably have some kind of notification system as well. Let's put that on a todo but keep it in mind for this."
- Re-asked after Q6: all four chosen: the facts, website address, name and description (the user also took the two non-recommended ones, name and description).
- Flags: description is long free text: the reviewer needs a readable before/after; a proposed website must be validated like the editor does (normalizeStoreUrl) and re-fetches screenshot/favicon on apply. Shipping time / ships-from only make sense for a store with a website.

### Q5 - What accepting an edit does
- Asked: live at once + draft patched / into the owner's draft only / live at once, draft untouched.
- Captured: live at once, draft patched too (recommendation taken).
- Flags: needs a Lambda that writes the live Store row and the Draft payload in one go, with an audit row (AuditLog) and a search re-index. Conflict case: draft has a DIFFERENT unpublished value for the same field (draft wins? suggestion wins?) -> still to decide.

### Q6 - How a suggestion is made
- Asked: pre-filled form with diff (recommended) / pick one field + new value / free-text note.
- Captured: "Pick one field, give the new value". The user overrode the recommendation: one field per suggestion, so each is trivially reviewable and accept/decline is per change.
- Consequences: a suggestion row = storeId, field, proposed value (typed per field), optional note, status. Reviewer sees "current -> proposed". Several suggestions for the same field can queue up; accepting one should not silently invalidate the others (decide: they stay, shown against the new current value).
- Flags: field list (Q4) still open and now matters per field type (chips vs text).

### Q7 - What a confirmed "closed" does
- Asked: taken offline (recommended) / stays visible with Closed banner / deleted.
- Captured: stays visible with a "Closed" banner. The page remains reachable (favourites, links, reviews keep context), clearly marked, out of default lists and search.
- Consequences: new state on Store (e.g. `closedAt`, set by the Lambda; `published` stays true). Needs: banner on the detail page, "Closed" pill on cards if shown at all, a list filter/toggle ("show closed stores"), search visibility rule (search Lambda + mock), near-me and shop pills skip closed stores, voting/commenting rules (still allowed?), and a way to REOPEN (owner/moderator).
- Flags: what exactly "hidden from default lists" means (not listed at all vs listed last with a pill) and whether closed stores still show in favourites, my stores and near me -> next question.

### Q8 - Where a closed store shows up
- Asked: hidden by default + toggle (recommended) / listed last with pill / only direct link + favourites.
- Captured: hidden by default with a "Show closed stores" toggle (recommendation taken).
- Flags: search Lambda needs a closed rule (hidden unless asked) and the mock too; the list filter must send/handle `closedAt`.

### Q9 - Report reasons
- Asked: besides "closed for good" (Q7), which reasons can a report have? (A suggested edit covers wrong facts, so reports are for things an edit can't fix.)
- Captured: duplicate of another store (reporter names which store via search + pick), scam / harmful / not a real store, website no longer works. Plus "closed for good" (Q7) and an "other, with a note" fallback.
- Consequences: reason list = closed, duplicate, scam, website_dead, other. Duplicate needs a target store id on the report. Each reason needs its own "what happens on confirm" rule (next question).
- Flags: "website no longer works" overlaps with a suggested edit of the website address; the dialog could nudge the reporter to suggest the new address instead.

### Q10 - What confirming a report does, per reason
- Asked: per reason, what happens when the owner or a moderator confirms.
- Captured (recommendation taken): closed = stays visible with Closed banner (Q7); duplicate = unpublish; scam / harmful / not a real store = unpublish; website no longer works = a "website may be down" marker/banner, nothing hidden; other = just resolved and logged, no automatic action.
- Consequences: unpublish reuses `published: false` (reversible, the owner can fix and republish; comments/votes survive). Needs a second new state on Store for the dead-website marker (e.g. `websiteDownAt`), cleared when the website is edited/accepted via suggestion. Duplicate keeps a pointer to the other store (show "Duplicate of X" to the owner). Scam should probably be visible to staff in the audit log and flag the owner (no sanction system exists yet).
- Flags: who can clear the dead-site marker; whether "closed" and "dead site" markers can coexist (probably closed wins); reopen flow for closed.

### Q11 - Where reports and suggestions are handled
- Asked: on the store itself + one admin queue / only admin queue / only on the store page.
- Captured: on the store itself AND one admin queue (recommendation taken). The owner sees a "N waiting" card on their store page / edit page with accept / decline inline; moderators get one queue under /admin across all stores (next to the shop review page). One shared decision component for both.
- User addition (unprompted): "When a moderator does something to unpublish the site, a notification should be shown to the owner with what happened. And when they visit the store (and edit it) a banner should be shown WHY the store is unpublished."
- Consequences: (1) any moderator unpublish (from a confirmed report AND the existing manual unpublish) carries a REASON (code + optional note), stored on the Store (e.g. `unpublishedReason`, `unpublishedNote`, `unpublishedAt`, `unpublishedBy` = staff, not shown by name to the owner), cleared on republish. (2) A banner with that reason on the store detail page and the editor, visible to the owner and staff (not the public: they just don't see the store). (3) The owner gets a notification telling what happened: this is the first real consumer of the parked notification system, so it needs at least a minimal in-app form. (4) Applies to the shop-review reasons too? (shop removal is separate, not asked).
- Flags: how the notification reaches the owner without email (in-app list / bell vs. banner + badge only) -> next question; whether the reason text is written by the moderator or chosen from a list.

### Q12 - How the owner is notified
- Asked: minimal in-app notifications now / banner + badge only / dashboard card.
- Captured: none of these. The user will build the notification system FIRST, as its own project; this feature assumes it exists. So nothing notification-related is built here: the feature only EMITS events (and the unpublish reason banner is built here, since it is state on the Store, not a notification).
- Consequences: the notification project is a PREREQUISITE of this feature (build order: notifications -> reports/suggestions). Events to hand to it: `store.unpublished` (owner; reason, note), `store.report.created` / `store.suggestion.created` (owner, if the owner is not the reporter), `store.report.decided` / `store.suggestion.decided` (reporter/suggester; outcome), `store.closed`, `store.reopened`. The notification system should define the emit API (Lambda helper + a client list); this spec only lists the events and their payload fields (store id, reason code, outcome), never user text.
- Flags: the notification project needs its own grill/spec (recipients, bell/list, unread, per-type preferences, email later, retention).

### Q13 - Unpublish reason format
- Asked: pick a reason + optional note / free text only / fixed list only.
- Captured: pick a reason (required) + optional note (recommendation taken). Reason is a code from a fixed, translated list (duplicate, scam/harmful, not a real store, other, ...), the banner shows the translated text plus the moderator's note underneath when present.
- Consequences: the manual unpublish dialog for moderators gets the same reason picker (a confirmed report pre-fills it from the report's reason). Owner unpublishing their OWN store needs no reason and no banner. The note is user text: never put it in telemetry or Sentry (see frontend Telemetry rules).
- Flags: none.

### Q14 - Accepted suggestion vs the owner's differing draft value
- Asked: draft wins / suggestion wins everywhere / block until the owner resolves.
- Captured: draft wins, the suggestion still goes live (recommendation taken). Live row gets the accepted value; the draft keeps the owner's own pending value, with a note on the draft that the field was changed by an accepted suggestion and their draft overrides it on next Publish.
- Consequences: the Lambda patches the draft payload ONLY when the draft's value for that field still equals the old live value (i.e. the owner did not touch it); otherwise it leaves the draft alone and sets a marker on the draft (e.g. `conflictFields`) that the editor reads to show the note. Resolves the Q5 flag.
- Flags: none.

### Q15 - Several suggestions for the same field
- Asked: queue + outdated marker / auto-decline the rest / one open per field.
- Captured: queue them; accepting one marks the others for that field "outdated" (recommendation taken). The reviewer sees them against the new current value and may still accept (replaces again) or decline. Nothing auto-rejects.
- Consequences: "outdated" is derived, not stored: a suggestion whose `baseValue` (live value when it was made) differs from the current live value. So the suggestion row stores `baseValue` too. Same user: one open suggestion per user per field per store (a new one replaces their old one), to keep one person from flooding.
- Flags: none.

### Q16 - Feedback to the reporter / suggester
- Asked: status on store page + notification / also a "My submissions" page / notification only.
- Captured: status on the store page + the notification (recommendation taken). On the store page, in the place they sent it from: "waiting", then "accepted" or "declined" with the reviewer's reason. The notification system tells them the outcome. No separate page.
- Consequences: same pattern as the shop card (own suggestions with a waiting / rejected line); decided rows stay visible to their author for a limited time (decide: until dismissed, as with shop suggestions via `removeSuggestion`).
- Flags: none.

### Q17 - Abuse limits
- Asked: one open report per store + 20 open total + 30/hour / stricter 5 open / only one-per-store.
- Captured (user's own words): "You can have a few reports open for a store. We always have the right to ban a user." So: NO one-report-per-store rule; one person may have a few reports open on the same store (different reasons make sense). The backstop against abuse is banning the user, not tight quotas.
- Consequences: still keep a modest safety net (a cap on open items per user and an hourly send cap, numbers to be set in the spec, generous) so one script cannot flood the queue before anyone bans it; same-field suggestions stay one open per user per field (Q15). A ban mechanism does NOT exist today (grep: no banned/suspended state in amplify/ or src/, only legal copy mentioning it): moderators need a way to block a user from reporting/suggesting (and ideally commenting/voting), and the Lambda must check it.
- Flags: ban = separate project/feature? Minimal version: a `bannedAt` flag on `Profile` set by moderators/admins, checked by the report/suggest/shop Lambdas (and later comments). Decide if it is in scope or a prerequisite like notifications. Also: deleting a banned user's open reports/suggestions (bulk dismiss).

### Q18 - Ban scope
- Asked: own project / minimal ban inside this feature / skip.
- Captured: own project, like notifications (recommendation taken). This feature only asks a shared helper "may this user report/suggest?" and assumes the ban system exists; until it does the helper returns true.
- Flags: ban project needs its own grill (who can ban, what it blocks, appeal, message to the banned user, bulk dismissal of their open items).

### Q19 - Reopening and interaction while closed
- Asked: reopen + comments and votes open / frozen both / comments stay, voting frozen.
- Captured: reopen allowed; comments stay open, voting frozen (user chose this over my recommendation, which kept both open).
- Consequences: owner/moderator "Reopen" action clears `closedAt` (also the way to undo a wrong report). Vote buttons are disabled with a reason ("closed") on detail pages and the vote Lambda/rules must refuse votes on a closed store; existing votes and the score stay visible. Comments keep working so people can still share experiences.
- Flags (checked in `amplify/data/resource.ts`): `Vote` is a plain model the client writes directly (owner rule, no Lambda), so "voting frozen" can only be enforced in the UI today; a determined user could still write a vote through the API. Accepted for now (same trust level as every other vote rule); a hard rule would need votes behind a custom mutation, which is out of scope. A closed store's vote count keeps showing as is.

### Q20 - Accepting a new website address
- Asked: re-fetch and keep old until new arrive / clear and re-fetch / refuse to accept if unfetchable.
- Captured: re-fetch screenshot and favicon, keep the old ones until the new arrive (recommendation taken). Accept validates the address like the editor does, saves it, calls the existing `store-screenshot` Lambda; a failed fetch never blocks the reviewer.
- Consequences: accepting a website also clears the "website may be down" marker (Q10). A store without a website (shops only) that gets a website suggestion becomes a normal website store; `shippingTime`/`shipFrom` suggestions only make sense when the store has a website (hide the field in the picker otherwise, Q4 flag). The suggested value is checked at SUBMIT time too (normalizeStoreUrl), so reviewers never see junk.
- Flags: none.

### Q21 - Reviewing a description suggestion
- Asked: side-by-side with word highlights / plain current vs proposed / proposed only.
- Captured: side by side, current vs proposed, with word-level highlights. User: "USE A LIBRARY FOR THIS" (no hand-written diff).
- Consequences: add a diff library as a DIRECT dependency (candidate: `diff` / jsdiff `diffWords`; `diff` is already in node_modules only as a transitive dependency, not in package.json). Verify the current API with context7 and run `just fix-lockfile` when building. Highlights must not rely on colour alone (inserted / removed marked with underline / strikethrough and visually hidden text for screen readers), and the diff helper is a small shared component reused by the owner card and the admin queue. Other text fields (name, website, facts) are short enough for plain "current -> proposed".
- Flags: none.

### Q22 - Storage
- Asked: two new models / one generic model / extend the Location* tables.
- Captured: two new models, `StoreReport` and `StoreSuggestion` (recommendation taken), same pattern as `LocationFlag` / `LocationSuggestion`: raw create/update/delete disabled, every write through a `store-reports` Lambda (ownership decided server-side: live `Store.owner` or the `Draft` owner, Moderator/Admin from the identity's groups), decided rows keep their outcome, readable by the author, the store's owner and staff.
- Sketch (for the spec): `StoreReport` = storeId, reporter, reason (closed | duplicate | scam | website_dead | other), duplicateOfStoreId?, note?, status (open | confirmed | dismissed), decidedBy, decidedAt, decisionNote. `StoreSuggestion` = storeId, field, proposedValue (JSON), baseValue (JSON, for the "outdated" check, Q15), note?, status (open | accepted | declined), decidedBy/At, declineReason. New Store fields: `closedAt`, `websiteDownAt`, `unpublishedReason`, `unpublishedNote`, `unpublishedAt`. Audit rows in `AuditLog` for every applied change (old/new value, `field` = the suggested field, `entityType: 'Store'`). Events emitted to the notification system (Q12).
- CASL: owner needs to read their store's open items (a read rule on owner-of-store is not expressible in Amplify auth, so the Lambda exposes a query `storeFeedback(storeId)` that checks ownership, like `lookupAddress`); moderators get a subject for the admin queue (extend `Location` or a new one -> still open).
- Flags: subject for the moderator queue; per-user caps (Q17) values.

### Q23 - CASL subject for the moderator queue
- Asked: new `StoreFeedback` subject / widen `Location` into `StoreReview` / reuse `Location`.
- Captured (user's own words, overrides all three): "Locations should not have been given its own module. This is part of the stores module. And it should be generic for stores." So: NO separate module/subject for review. Everything store-related (shops, reports, suggestions) is part of the Stores module, and the moderator review capability is ONE generic store permission.
- Consequences: (1) REFACTOR what was built earlier today: delete `src/modules/locations/` and the `Location` subject (+ its entry in `src/modules/index.ts`, `tests/unit/ability.test.ts`, `policy-consistency` expectations, the `can('admin','Location')` in `src/views/admin/index.vue`, `useLocationModeration`'s guards); `/admin/stores/locations` becomes part of the generic store review page. (2) Permission: a new action on the existing `Store` subject, e.g. `review`, in `StoreModule.groupActions` (`Moderator: [..., 'review']`; Admin already has everything). It must NOT be `admin` (that opens All Stores and Store Tags, which Moderators must not get). Admin pages gate with `action: 'review', subject: 'Store'` route meta. (3) The Lambdas decide by group server-side as before, so the CASL change is UI gating only. (4) The ONE admin queue covers shops, reports and suggestions (and later anything else store-related).
- Flags: confirm one combined page vs. a page per kind (my reading: one "Store review" page with the three kinds as sections/tabs and one pending count on the admin card); check the `AppModule`/CASL types accept a custom action name like `review`.

### Q24 - Shape of the review queue
- Asked: one page with tabs per kind / one page, one mixed list / one page per kind.
- Captured: ONE page, ONE mixed list (user chose this over my recommendation of tabs): a single chronological list of everything waiting (shop suggestions, shop reports, store reports, store suggestions), filterable by kind, one pending count on the admin card.
- Consequences: a list item is a union type; each kind renders its own row body (address + map link; report reason + note; field current -> proposed, with the description diff) inside one shared row shell with the same accept / decline actions and decline reason. Needs a generic "review item" shape in the frontend (`kind`, `storeId`, `createdAt`, author) built by a composable that merges the four sources (replacing `useLocationModeration`'s single source), sorted by `createdAt`. Kind filter = chips. Owner-facing card on the store page reuses the same row components, limited to that store (and the owner's own store only shows the kinds the owner may decide: all of them per Q3).
- Flags: sorting/priority (scam reports first?), pagination of the merged list, who sees which kinds (moderators all; owners only their store).

## Open flags (pending input)
- PREREQUISITE (separate project): user ban system (Q18). This feature calls a shared "may this user report/suggest?" helper; no ban built here.
- PREREQUISITE (separate project, built FIRST per the user, Q12): notification system (owner told a report/suggestion is waiting or the store was unpublished; reporter/suggester told the outcome). This feature assumes it exists and only emits events (see Q12). Needs its own grill/spec.
