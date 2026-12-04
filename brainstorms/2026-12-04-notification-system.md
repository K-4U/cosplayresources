# Notification system: Brainstorm / Discovery Notes
Date: 2026-12-04 · Goal: Design a notification system for cosplayresources (what it notifies about, where it shows, how it is built), so the parked store reports / suggested edits / location review features can plug into it.

## Summary / key decisions
- Goal: general notification system, built in phases: (1) outcomes of moderation to owners/suggesters, (2) moderator alerts, (3) engagement/social. (Q1)
- Channel: in-app only first (bell + unread badge + list); email later via existing SES. (Q2)
- Phase 1 events: moderator unpublish + reason (owner), suggestion approved/rejected (suggester), report handled (reporter). Draft/publish review outcome is deferred until the planned review step exists; adding event types must be easy (registry + one `notify()` helper). (Q3, Q14) Banner on store page stays separate. (Q3)
- Notifications are created server-side only, by the Lambda/mutation doing the action; clients read/mark-read/delete own. (Q4)
- Row stores type + params + target link, rendered client-side via i18n (en/nl); no title snapshot. (Q5)
- Delivery: fetch on load, then AppSync realtime subscription scoped to own rows. (Q6)
- UI: bell with unread badge + dropdown in the app bar, full `/notifications` page. (Q7)
- Realtime cost checked: AppSync ~$0.08 per million connection-minutes + $2 per million messages; negligible, websockets stay. (Q6)
- Phase 2: staff alerts fan out one row per staff member on new report/suggestion. (Q9)
- Resolved items: other staff rows stay, flagged "handled by <name>" (staff-only name), excluded from unread count. (Q10)
- Phase 3: comment/reply, votes/favourites (batched), featured; no follow feature. Needs a stream-based producer since those writes are client-side today. (Q11)
- **Phase 3b decisions (Q25-Q33):** upvotes only (never downvotes) and favourites (count, never who) notify the owner of a tip or store, as **milestones**: upvotes 1, 5, 10, 25, 50, 100, then every 100; favourites 1, 3, 5, 10, 25, ... (tail assumed 50, 100, then every 100). `notify()` gets an optional `dedupeKey` (row id = hash(dedupeKey, recipient)) so retries and unvote/revote never double a milestone. **Featured**: when a `FeaturedCosplay` becomes `active`, the credited cosplayer and photographer (members only) get ONE `Featured.featured` notification (`role`: cosplayer | photographer | both), linking to `/`. Tips cannot be featured (`FeaturedCosplay.tipId` is a dead field). All new types are mutable engagement types with their own Preferences switch.
- Preferences: per-type toggles from the start, stored in the module settings (`ModuleSettings`, not Profile), checked by producers. Moderation outcomes are not mutable; staff alerts and engagement are. (Q12, Q13)
- Toast: shown via the existing `useToastStore` on a websocket arrival (one each) and at page load (one summary "N unread", or the single item's own text). (Q16, Q17)
- Design constraints: typed registry (type -> category, mutable, recipients, link, i18n key) + one server `notify()` helper in `amplify/shared/`; Notification needs a handled state (staff rows) and `expiresAt` (90 d TTL); unread badge excludes handled rows. (Q4, Q10, Q14, Q15)
- Modules declare their notification types on `AppModule` (pure TS file per module, shared with the backend); `notify()` takes at least module + type; the preference toggles and the settings UI are generated from those declarations. Guests cannot report, so reporters always have an account. (Q18, Q19)
- Backend: ONE notifications Lambda does all notification work (validate against the generated aggregate of module declarations, recipients, preferences, rows, handled state); other backend code only calls a typed `notify()` helper that triggers it. (Q20)
- Trigger: `notify()` puts an EventBridge event -> SQS queue (+ DLQ) -> notifications Lambda (fire-and-forget, idempotent consumer, batch partial failures); the row appears shortly after the action. (Q21)
- Recipient: types declare `audience` (`user` needs `to`, `staff` fans out); call also carries `target`, `params`, `actor`; typed from the declarations. (Q22)
- Phase 3 comments: DynamoDB stream on `Comment` (INSERT only) -> `comment-notifier` Lambda -> `notify()`; types `Comments.commentOnOwn`, `Comments.replyToYours`; replies win over comment-on-own for the same person. (Q23)
- Corrections made during the session: preferences go in `ModuleSettings` not `Profile` (Q12); Q3d dropped from phase 1 (Q14).
- Interactions: click-to-open (marks read), mark (all) read, delete one/all, TTL expiry of 90 days read or unread. (Q8, Q15)

## Context found in the repo (before Q1)
- Parked by earlier brainstorms: `2026-12-04-store-reports-and-suggested-edits.md` (events: report/suggestion created, decided; owner told when a moderator unpublishes their store, with the reason) and `2026-12-04-store-ship-to-and-physical-locations.md` (reviewer queue, "no email, no notifications for now", open: what Reject does / notify suggester).
- Email infrastructure exists or is planned: `2026-07-29-ses-email-setup.md`, `amplify/shared/email-builder.ts`, `amplify/functions/notify-password-changed/` (SES send, currently the only Lambda-initiated email).
- No in-app notification model, bell or inbox exists yet (grep for notif/inbox found only the email pieces and unrelated toast/snackbar code).
- Existing admin pattern: `adminCard` meta with pending counts on `/admin`.

## Q&A log

### Q1 — Main goal
- Asked: What should the notification system achieve: outcome messages to owners/suggesters, moderator alerts, engagement/social, or all?
- Captured: **All of the above, in phases.** A general system; first consumer is moderation outcomes (store unpublished + reason, suggestion/report decided), then moderator alerts, then engagement/social.
- Implication: design the event/notification model generically from the start (typed events, recipients, payload), but ship phase 1 minimal.
- Flags: which phase-1 events exactly, and what the later phases contain -> next questions.

### Q2 — Channels
- Asked: In-app, email, push, or a combination?
- Captured: **In-app only first** (bell with unread badge + list). Email (reusing SES infra) is a possible later add-on; design so a channel layer can be added without reshaping the data.
- Flags: none.

### Q3 — Phase 1 events
- Asked: Which events does phase 1 notify about?
- Captured: **All four**: (a) store/content unpublished by a moderator + reason (owner), (b) suggestion approved/rejected (suggester), (c) a report you filed was handled (reporter), (d) draft/publish review outcomes (author approved / sent back).
- Note: (a) also keeps the separate banner-with-reason on store page + editor from the reports brainstorm; the notification does not replace the banner.
- Flags: (d) depends on how the generic draft system's review flow ends up working. Code/notes check: the draft brainstorm (2026-12-01) describes owner-edited drafts on published items, no approve/send-back reviewer step found; so (d) may have no producing event today. Confirm with user.
- Code finding: moderation of locations already runs through Lambda-backed mutations (`reviewLocation`, `resolveFlag`, `removeLocation`, `removeSuggestion`, `flagLocation` in `amplify/data/resource.ts`), so those Lambdas are natural producers.

### Q4 — Who creates notification records
- Asked: server-side in the acting Lambda, client-side with staff auth rule, or DynamoDB stream?
- Captured: **Server-side, in the acting Lambda.** The mutation that performs the moderation action writes the Notification row itself (shared helper in `amplify/shared/`). Clients can only read, mark-read and delete their own notifications; nobody can create one from the client.
- Consequence: moderator unpublish of a Store (currently a plain model update) needs a server-side path (new mutation) so it can emit a notification and carry the reason. Fits the reports brainstorm, where every unpublish already needs a reason.
- Flags: none.

### Q5 — Content and i18n
- Asked: store rendered text, or type + params rendered client-side?
- Captured: **Store type + params, render with i18n.** Row holds `type` (e.g. `store.unpublished`), `params` (e.g. reason code, moderator note), and a link target (entity type + id); the client renders the sentence in the reader's locale from `src/locales`. The option with a denormalized title snapshot was NOT chosen.
- Open consequence: with no snapshot, a notification about a deleted/renamed target must degrade gracefully (fall back to generic wording, no dead link). Decide when designing the list UI.
- Flags: none.

### Q6 — Freshness / delivery to the open app
- Asked: load + refetch on navigation, realtime subscription, or polling?
- Captured: user wants **fetch on load, then realtime over AppSync websockets** ("I know appsync has support for this"). Use a model subscription (`observeQuery` / `onCreate` filtered to the signed-in user's own notifications), subscribed once per signed-in session through `useData()`, unsubscribed on sign-out and `onBeforeUnmount` (project rule).
- Consequences: subscription auth must be owner-scoped so users only receive their own rows; phase 2 moderator alerts need group-scoped delivery (staff see staff notifications); the Playwright mock backend (`src/testing/e2e-mock`) needs a fake push path; the rest-sync rewrite branch (Quarkus/CDK) will need an equivalent realtime mechanism (flag: AppSync subscriptions do not exist there).
- User caveat (mid-Q7): "Unless websockets are SUPER expensive." Checked AppSync pricing (aws.amazon.com/appsync/pricing, 2026-12-04): GraphQL real-time updates $2.00 per million (metered in 5 KB units) + $0.08 per million connection-minutes; data transfer billed separately. Worked example: 1,000 users each connected 1 h/day for a month = 1.8M min = ~$0.14; even 10,000 users connected 24/7 for a month = 432M min = ~$35. Notifications are rare, so message cost is negligible. **Verdict: not expensive; realtime stays.**
- Flags: rest-sync equivalent of AppSync subscriptions -> decide when porting (not blocking now).

### Q7 — UI surface
- Asked: bell + dropdown + page, bell only, or page only?
- Captured: **Bell in the app bar with unread badge and dropdown of latest items, plus a full `/notifications` page** (full list, mark all read, delete).
- Flags: where the bell sits given the left nav rail was removed (2026-11-30 brainstorm) and the shortcuts/page-actions dialog (2026-12-03) -> check app bar layout when designing; mobile behaviour of the dropdown.

### Q8 — Interactions and retention
- Asked: what can a user do with a notification?
- Captured: **All four**: click opens the target and marks read; mark read / mark all read; delete one / clear all; auto-expire via TTL.
- Flags: TTL length (suggest 90 days) not yet decided; whether unread ones also expire.

### Q9 — Phase 2: staff alerts
- Asked: keep admin pending counts, fan out one row per staff member, or one shared group notification?
- Captured: **Fan out one row per staff member** (user chose this over my recommendation to keep admin counts only). Each moderator/admin gets their own Notification row when a report/suggestion is created.
- Consequences: producer must list the staff group members (Cognito `ListUsersInGroup`, via a Lambda with that permission; same pattern family as `set-user-group`); rows can go stale when another moderator handles the item, so the handler should also clear/auto-resolve the other staff rows for that item (target-based cleanup), or the rows get a "handled" rendering; fan-out cost grows with staff size (small).
- Flags: stale-row handling when one moderator resolves it (delete others' rows vs mark handled) -> next question; should staff alerts be per-category opt-out?

### Q10 — Stale staff rows when a colleague resolves the item
- Asked: delete the other staff rows, keep as handled, or leave untouched?
- Captured: **Keep, mark as "handled by <name>"** (user's wording). Other staff rows for the same target stay, count as read, and render as handled by the resolving moderator.
- Consequences: Notification needs a handled state (e.g. `handledAt` + `handledBy` display name/id) written by the resolving mutation to all rows sharing the target; the unread badge must exclude handled rows; the `<name>` is shown to staff only (never to owners/reporters, consistent with the reports brainstorm where the acting moderator is not named to the owner); store the handler's identifier and resolve the name at render time, or snapshot it in params (decide; renaming/deleted account edge case).
- Flags: handler name source (snapshot vs lookup) -> design time.

### Q11 — Phase 3 events
- Asked: which engagement events are wanted eventually?
- Captured: **Reply/comment on my tip or store; votes or favourites on my content; my content got featured.** NOT chosen: follow cosplayers/stores/tags (no follow feature, out of scope).
- Consequences: comments/votes/favourites are created client-side today via models (`Comment`, `Vote`, `TipFavourite`, `StoreFavourite`), which conflicts with Q4 (server-side creation only): phase 3 needs a DynamoDB stream on those models (or move to mutations) to emit notifications. Votes/favourites need batching/aggregation (one row per target, count in params) to avoid spam. Notifying about own actions must be suppressed (commenting on own tip).
- Flags: batching rule for votes/favourites (per target, time window?) -> later, phase 3 design.

### Q12 — Preferences
- Asked: no preferences initially, per-type toggles from the start, or never?
- Captured: **Per-type toggles from the start** (user chose this over my recommendation to defer). Settings page with a switch per notification type; every producer checks the recipient's preference before writing a row.
- Consequences: CORRECTED after reading `frontend.instructions.md` (Module settings): per-user preferences belong in `ModuleSettings` (one row per user + `AppModule.key`, JSON `values`, rendered by the generic `/preferences` page via `AppModule.settingsComponents`), NOT on `Profile`. So: a Notifications settings (`src/modules/notifications/settings.ts`, defaults = all on) + one settings component in `components/settings/` bound with `useSettings`; no schema change for new types. The producer Lambda reads the recipient's `ModuleSettings` row through its own IAM role (the model is owner-only for clients, which is fine); a missing row means defaults (all on); the settings UI lists types grouped by category (moderation outcomes, staff alerts, engagement); staff alerts only shown to staff; open question whether security/moderation-critical types (store unpublished) may be muted at all, since the owner may never learn why — the banner on the store page still shows why, so muting is arguably fine.
- Flags: are any types non-mutable (e.g. unpublished-by-moderator)? -> next question.

### Q13 — Mandatory types
- Asked: may users mute moderation outcomes?
- Captured: **Moderation outcomes are always on** (unpublished-by-moderator, suggestion decided, report handled). Only staff alerts and engagement types are toggleable.
- Consequence: the type registry carries a `mutable` flag per type; the settings page only lists mutable types.
- Flags: none.

### Q14 — Draft/publish review outcomes (resolves Q3d flag)
- Asked: drop, keep as planned type, or a review step is planned?
- Captured: **A review step is planned; ignore it for now.** Not in phase 1 scope, but "it should be easy to trigger notifications": adding a new event type later must be a small change (register type + call one shared helper from the new mutation).
- Design requirement: a single typed registry (type -> category, mutable, recipient rule, link builder, i18n key) and one server helper `notify(type, recipients, target, params)` in `amplify/shared/`; new events never touch the UI list code.
- Flags: none (Q3d flag closed).

### Q15 — Retention
- Asked: TTL length.
- Captured: **90 days from creation, read or unread** (single `expiresAt` set at creation; DynamoDB TTL).
- Flags: none.

### Q16 — Toast on arrival (user addition at the backstop)
- Asked: anything we have not touched?
- Captured: when the websocket delivers a notification, **or the page loads with a new unread notification, show a toast in the existing toast library.**
- Code finding: the toast is `useToastStore` (`src/stores/toast.ts`, rendered by `AppToastQueue` in `App.vue`, a Vuetify `VSnackbarQueue`). `show({text, subtitle, color, timeout})` accepts extra keys (`[key: string]: any`) but a click action / link is not defined yet; a queue shows ONE toast at a time (the failures queue is separate for this reason).
- Consequences: a muted type never creates a row, so it never toasts; mandatory types always toast; the toast text is rendered from the same type registry + i18n as the list; the toast must be announced to screen readers (snackbar `role="status"`) and should offer an action to open the target.
- Flags: what the toast does with several unread at page load (one summary vs one each) -> next question; toast click/action support needs checking in `AppToastQueue`.

### Q17 — Toasts at page load
- Asked: summary toast, one per unread, or only since last visit?
- Captured: **One summary toast** at page load ("You have N unread notifications", action opens the list); a single unread shows its own text. Realtime arrivals during the session each get their own toast.
- Flags: none beyond Q16 (toast action support).

### Q18 — Modules declare their notification types (user addition, after wrap-up)
- Captured: **a module reports which notifications it can trigger, on `AppModule`**, so we can tell whether a user wants a given one. The call to show/send a notification takes **at least the module and the type** (e.g. `notify({module: 'Store', type: 'unpublished', ...})`).
- Replaces the "single central registry" idea of Q14: the registry is now the union of what every module declares on `AppModule` (new optional field, same style as `settingsComponents` / `draftType`).
- Each declared type carries: key (unique within its module), category (outcome / staff / engagement), `mutable` (Q13), recipient rule, link builder, i18n key for the text and the settings label. The Notifications settings page (Q12) is generated from these declarations, grouped by module, so adding a type never touches the settings UI; the producer checks the recipient's `ModuleSettings` toggle by (module, type) before writing a row.
- Code finding: `AppModule` is in `src/modules/types.ts`; module `index.ts` files import Vue components, so the backend cannot import them. Precedent for backend importing a pure file from `src/`: `amplify/functions/notify-password-changed/handler.ts` imports `src/config/legal`. So each module's declaration should be a pure TS file (no Vue, no Amplify imports), e.g. `src/modules/<feature>/notifications.ts`, referenced from `AppModule.notifications` and imported by the backend `notify()` helper through one aggregate in `src/modules/notifications/`.
- Consequences: `notify()` is typed on (module key, type key) so a typo fails the type-check; the Notification row stores `module` + `type`; a module with `enabled() === false` produces and lists nothing; the e2e mock and the Quarkus port reuse the same declaration files.
- Flags: how the backend gets the aggregate (static import list vs generated file) -> answered in Q20.

### Q19 — Guest reporters
- Captured: **Guests cannot file reports**, so every reporter has an account and can be notified. Flag "Reporter notification needs an account" is closed.

### Q20 — Generated aggregate, and ONE notifications Lambda
- Asked: how does the backend learn the declared types (pure file + hand-kept aggregate, generated aggregate, or a backend copy)?
- Captured: **Generated aggregate** (a script scanning `src/modules/*/notifications.ts`, in the style of `generate:icons`; a unit test fails on a stale one). Plus a user addition: **there is ONE Lambda that does notifications.** Whenever the backend needs to notify, it triggers this Lambda: "most notifications will be triggered by the backend anyway".
- Consequences: that Lambda owns everything that is not UI: validate (module, type) against the generated aggregate, resolve recipients (owner, suggester, reporter, staff fan-out via the Cognito group), check each recipient's `ModuleSettings` toggle (Q12/Q13), write the `Notification` rows, set `expiresAt`, and stamp staff rows as handled (Q10). Producers (`reviewLocation`, `resolveFlag`, new store unpublish mutation, later the phase 3 stream consumer) stay thin: they call a typed `notify({module, type, ...})` helper from `amplify/shared/` that only hands the request over. Single place for the rules of Q4, Q10, Q12, Q13, Q15; adding an event type touches only the module's declaration file (Q14).
- Flags: HOW producers trigger it (direct Lambda invoke vs EventBridge/SQS) and whether the producer waits for the result -> next question. Amplify Gen 2 can hit cyclic stack dependencies when functions reference each other's ARNs; the repo already avoided this once for the featured image with EventBridge (2026-11-19-featured-cosplayer.md).

### Q21 — Trigger mechanism
- Asked: EventBridge fire-and-forget, direct async invoke, or direct sync invoke?
- Captured: **EventBridge event, fire-and-forget.** `notify()` in `amplify/shared/` does `PutEvents` on a bus; the notifications Lambda is the rule target. Producers need only `events:PutEvents` (no function ARN, so no stack cycle); retries + DLQ come from EventBridge/Lambda; a notification failure never fails the moderation action; the row appears a second or two after the action.
- Consequences: the notifications Lambda is idempotent (event id / dedupe key per (type, target, recipient) so a retry never doubles a row); its failures go through `reportError()` (Lambda `catch` rule); the e2e mock replaces the bus with a direct in-memory call; the Quarkus port needs an equivalent (SQS/EventBridge). Event bus: the default bus with a rule on a `source` + `detail-type`, or a dedicated bus (decide when building).
- **Amendment (user, end of session): EventBridge gets an SQS queue and a DLQ.** Path is now `notify()` -> EventBridge rule -> **SQS queue (with a DLQ)** -> notifications Lambda (SQS event source, partial batch failure, `maxReceiveCount` then DLQ). Replaces "retries + DLQ come from EventBridge/Lambda" above. Consequences: the Lambda handles batches and reports failures per message id; DLQ gets a CloudWatch alarm (and a `reportError()` path) so dead notifications are not silent; the queue is standard (not FIFO), so idempotency via the dedupe key stays mandatory.
- Flags: none.

### Q22 — Who is the recipient? (user question: "doesn't notify also need a targetUser?")
- Asked by user: the `notify()` call needs a recipient; the design was unclear about it.
- Captured: yes. Each declared type has an **audience** (`'user'` or `'staff'`). The call carries `to` (a user id) for audience `user`; for audience `staff` there is no `to` and the notifications Lambda fans out over the staff group (Q9). Also `target` (entity kind + id, for the link and for the handled stamp), `params` (typed per type) and `actor` (who did it: suppresses self-notification and feeds "handled by").
- Typing: `notify()` is a discriminated union derived from the declarations: `to` is required for user types and forbidden for staff types; `params` has the type's own shape.
- Flags: how the "handled" stamp (Q10) is called (second helper `markHandled({module, target, by})` vs a `handled` option on the resolving `notify`) -> design time.

### Q23 — Walk-through: someone places a comment (phase 3), DECIDED: DynamoDB stream (user: "looks good")
- Update: user accepted the stream approach after seeing the diagram + pseudocode; the `postComment` mutation alternative is NOT chosen. The only change requested: EventBridge gets SQS + DLQ (see Q21 amendment). Diagram/pseudocode in the conversation: Browser -> Comment table (stream, INSERT only) -> `comment-notifier` Lambda (looks up content owner + parent comment author, skips the commenter, merges duplicates) -> `notify()` -> EventBridge -> SQS (+DLQ) -> notifications Lambda (checks `ModuleSettings`, writes row, dedupe key, 90 d expiry) -> AppSync -> recipient's bell + toast.
- Asked by user: how would a place-comment flow go?
- Code facts: `CommentSection.vue` does `client.models.Comment.create(...)` straight from the browser (top comment and reply, `authMode: 'userPool'`); `owner` on Comment is the author's sub, written by Amplify; `Store`, `Tip` and `NewsItem` all have an `owner` field; a reply carries `parentCommentId`; tips add `commentType`. No DynamoDB stream exists anywhere in the repo yet (the featured image flow used EventBridge S3 events instead).
- Proposal: leave the client untouched. A **DynamoDB stream on the Comment table** feeds a small stream Lambda that handles INSERT only (ignores MODIFY, so soft-delete anonymising and edits never notify). It loads the parent (Store/Tip/NewsItem) for its `owner`, and for a reply the parent comment for its `owner`, then calls `notify()` with explicit `to`. The generic notifications Lambda stays unaware of comments.
- Rules: (a) comment on someone's content -> `Comments.commentOnOwn` to the content owner; reply -> `Comments.replyToYours` to the parent comment's author; (b) the commenter never notifies themselves (`actor` filter); (c) if both resolve to the same person, they get only the reply notification; (d) params carry `commentType` (tips) and the comment id for the `#comment-<id>` deep link (the route `entityPath` pattern the audit log already uses); (e) both types mutable (phase 3 engagement).
- Alternative not chosen yet: replace the client `create` with a `postComment` mutation Lambda like `softDeleteComment` (also gives rate limiting/anti-spam); bigger change touching `CommentSection.vue`.
- Flags: user to confirm stream vs mutation; the stream needs a new Lambda with a DynamoDB event source (Amplify Gen 2 wiring in `backend.ts`) and read access to Tip/Store/NewsItem; rest-sync equivalent.

### Q24 — Notification sound (user addition after the break announcement)
- Captured: play a short "ding" when a NEW notification arrives. **Toggleable.** User will supply the real file (`ding.mp3`); a placeholder is acceptable meanwhile.
- Placeholder: no mp3 encoder on this machine (no ffmpeg/lame), so a generated `public/sounds/ding.wav` (0.7 s, mono, two decaying sine partials, ~60 KB) exists. Replace with the real file and change the one path constant; keep it small (under ~50 KB).
- Design: setting `soundEnabled` (default ON? -> decide) in the Notifications module settings next to the type toggles (`useSettings`, no schema change). Plays only for live websocket arrivals, never for the page-load summary toast. Never for muted types (no row, no toast). Browsers block audio before the first user gesture: the `play()` promise rejection is expected and must be swallowed silently (not `captureHandledError`, it is environmental; at most `trackEvent('sound_blocked')`). Serve from the site itself (`/sounds/...`, no third party; `no-third-party-requests.spec.ts`). Respect reduced-motion? Not required, but keep volume modest. Do not play on every notification of a burst: at most once per few seconds. Sound plays in one tab only if several are open (BroadcastChannel/lock) -> optional.
- Flags: default on or off; one global sound toggle or per type (recommend one global); throttle window.

## Phase 3b grill: votes, favourites, featured (2026-12-04, after comments shipped)

Goal: settle what votes / favourites / "featured" notify about, to whom, and how they are batched. Comments are DONE (`Comment.commentOnOwn`, `Comment.replyToYours`, `comment-notifier` stream Lambda).

Code facts found before Q25:
- `Vote`: `value` (integer), `storeId` or `tipId`, `owner` = voter. Public read. Votes exist on tips and stores only (NewsItem has none). `Tip` has `votes: hasMany('Vote','tipId')`, so a per-tip index exists.
- `TipFavourite` / `StoreFavourite`: `tipId` / `storeId`, `owner` = favouriter; readable ONLY by the owner and Admin (favourites are private to the person who made them).
- `FeaturedCosplay`: Admin-curated (owner may also edit), optional `tipId` link to a tip, credits `cosplayer` / `photographer` each with an optional `userId`, `active` flag, image processing is async (`resize-featured-image`). `Store.owner`, `Tip.owner`, `NewsItem.owner` all exist.
- Notification pipeline already supports: actor exclusion, per-type mute (mutable), `commentId`-style params, link built from target + params.

## Q&A log (phase 3b)


## Build plan (draft, to start after the break; nothing is built yet)
Phase 1 first, designed so phases 2 and 3 only add declarations/producers.
1. **Schema**: `Notification` model (`owner`, `module`, `type`, `target` {kind,id,path}, `params` JSON, `readAt`, `handledAt`, `handledBy`, `expiresAt` TTL; owner-only read/update/delete, no client create; subscription scoped to owner). Owner runs `npx ampx sandbox` (never run by Claude).
2. **Declarations**: `AppModule.notifications` field in `src/modules/types.ts`; `defineNotifications()` helper + types (pure TS, no Vue); `src/modules/<feature>/notifications.ts` for Stores (`unpublished`, `suggestionDecided`, `reportHandled`, staff `reportFiled`/`suggestionFiled`); `npm run generate:notifications` -> generated aggregate + unit test for staleness and for "every module declaration is in the aggregate".
3. **Backend**: `notify()` helper in `amplify/shared/`; EventBridge rule -> SQS + DLQ -> `notifications` Lambda (dedupe key, `ModuleSettings` check, staff fan-out via Cognito group, handled stamping); DLQ alarm; `reportError()` in catch blocks; hook the existing producers (`reviewLocation`, `resolveFlag`, store unpublish mutation with reason).
4. **Frontend**: Notifications store/composable (`useData()` fetch + subscription, unsubscribe on sign-out/`onBeforeUnmount`), bell + dropdown in app bar AND mobile drawer (check 1145px fit), `/notifications` page, toast (summary at load, one per live arrival; check `AppToastQueue` action support), Notifications settings card generated from declarations (`settingsComponents`), i18n en + nl.
5. **Tests/mocks**: unit tests (declaration typing, aggregate, notifications Lambda logic); e2e mock with an in-memory `notify()` and fake push; `tests/e2e/MOCK_CHANGES.md` entry; rest-sync port after commit.
6. **Phase 3a DONE**: `comment-notifier` stream Lambda. **Phase 3b BUILT (2026-12-04, not deployed)**: `dedupeKey` on `notify()`; streams on `Vote` (INSERT, value > 0), `TipFavourite` / `StoreFavourite` (INSERT) -> milestone types on the Tip and Store modules (`upvoteMilestone`, `favouriteMilestone`, param `count`); stream on `FeaturedCosplay` (active false -> true) -> `Featured.featured`; en/nl strings, mock hooks, unit tests, rest-sync port.
Order of work suggestion: 1 -> 2 -> 3 (one producer end to end: store unpublish) -> 4 -> 5.

## Open flags (pending input)
- Quarkus/CDK rewrite has no AppSync: what carries realtime notifications there (SSE/WebSocket)? -> owner, at port time.
- Toast action: `AppToastQueue` may not support a click/link action; check and extend if needed (needed for "open the list" / "open the target"). -> implementation.
- Handler name on staff "handled by" rows: snapshot in params vs resolve at render (renamed/deleted accounts). -> design time.
- Bell placement in the top bar + mobile drawer (both must be updated per nav rules; check the 1145px fit) and mobile bottom-sheet dropdown. -> design (`design-planner`).
- ~~Phase 3 batching rule for votes/favourites~~ -> decided (Q27-Q29): milestones + dedupeKey. Comments' stream producer is built.
- ~~Favourites ladder tail~~ confirmed (Q34). Dead `FeaturedCosplay.tipId` is KEPT (Q34).
- Counting: Vote has a per-tip index, `StoreFavourite` / `TipFavourite` / store votes have none yet; the producer needs a count per target. -> build decision (add `index('tipId')` / `index('storeId')` or count with a filtered Query).
- Sandbox schema change (new `Notification` model, subscription auth) needs the user to run `npx ampx sandbox`; also e2e mock and rest-sync port. -> implementation.

### Q25 — Which votes notify (phase 3b)
- Asked: upvotes only, up and down, or no vote notifications?
- Captured: **Upvotes only.** Downvotes never notify (keeps the bell encouraging, no pile-on pushes). Applies to tips and stores (the only votable things).
- Consequences: the producer filters on `value > 0`; a vote that changes from up to down (update) never "un-notifies" and a vote flipped later does not re-notify (decide in the batching question).
- Flags: none.

### Q26 — Do favourites notify (phase 3b)
- Asked: yes as a count / no / merged with upvotes?
- Captured: **Yes, as a count, never who** (favourites are owner-private; the notification must not reveal the favouriter). Own type, separate from upvotes (own mute switch), same batching rule as upvotes (decided next). Applies to tips and stores.
- Flags: none.

### Q27 — Batching rule for upvotes and favourites (phase 3b)
- Asked: milestones / one updated row per target / daily digest?
- Captured: **Milestones.** One notification when a target's count reaches a threshold ("Your tip reached 10 upvotes"). No timers, no update-in-place rows. A vote removed and re-added must not re-notify a milestone that was already sent.
- Consequences: needs a stable dedupe key per (target, type, milestone) so a stream retry or an unvote/revote cannot create a second row; today a row id is hash(EventBridge event id, recipient), which differs per attempt -> `notify()` needs an optional `dedupeKey` (decide in a later question). Counting needs a per-target count (Vote has a per-tip index; favourites have none yet).
- Flags: the actual thresholds -> Q28.

### Q28 — Milestone thresholds (phase 3b)
- Asked: one shared ladder or separate ones?
- Captured: **Separate ladders.** Upvotes: 1, 5, 10, 25, 50, 100, then every 100. Favourites (rarer): 1, 3, 5, 10, 25, ... (user's pick of the "lower ladder" option).
- Flags: the tail of the favourites ladder was not spelled out; working assumption **1, 3, 5, 10, 25, 50, 100, then every 100** -> confirm at the backstop.

### Q29 — Dedupe of milestones and stream retries (phase 3b)
- Asked: dedupeKey on notify() / only the crossing INSERT / sent-milestone field on the target?
- Captured: **`dedupeKey` on `notify()`.** Optional string; the notifications Lambda hashes (dedupeKey, recipient) into the row id instead of (event id, recipient), so a retry or an unvote/revote hits the existing row and is skipped. Key shape e.g. `Vote#tips#<tipId>#10`. Applies to the new milestone types; also usable to harden comments against stream retries.
- Known limit (accepted by choosing this): the guarantee lasts while the row exists. The owner deleting the notification, or the 90-day TTL, frees the id, so a later revote could re-send that milestone. Acceptable for a count milestone.
- Flags: none.

### Q30 — Featured: who is told (phase 3b)
- Asked: owner of the linked tip / credited cosplayer / credited photographer (multi-select).
- User reaction: "Wait, we can feature tips? 😂" -> **No.** `FeaturedCosplay.tipId` exists in the schema but nothing in `src/` (admin form, home page, types) reads or writes it, and the featured-cosplayer brainstorm never mentions it: a featured entry is a photo, not a tip. Dead field (candidate for cleanup, not part of this work).
- Captured: **the credited cosplayer and the credited photographer**, only when the credit is a member (`credit.userId` set; free-text credits and Instagram-only credits have no account, nobody to notify). The tip owner option is dropped.
- Flags: dead `FeaturedCosplay.tipId` -> mention to the user as a possible schema cleanup (site not live, so removable without migration).

### Q31 — Featured: the moment it fires (phase 3b)
- Asked: on create / when it becomes active / every time it becomes active?
- Captured: **When `active` becomes true** (on create already active, or a later switch-on): the moment it really shows on the home page. Switching off and on again does NOT re-notify (dedupe `dedupeKey` `Featured#<entryId>` per recipient, see Q29). The producer is a stream on `FeaturedCosplay` (MODIFY where active false -> true, plus INSERT with active true), same pattern as `comment-notifier`.
- Consequences: one notification per person per entry even when they are both cosplayer and photographer (same dedupe key + recipient = same row id).
- Flags: wording/link when someone holds both roles; where the featured photo is viewed (link) -> Q32.

### Q32 — Featured: link (phase 3b)
- Asked: home page / home page anchored to the carousel / no link?
- Captured: **Home page (`/`)**, where the featured carousel is. Target `{kind: 'featured', id: <entryId>}`, link ignores the id.
- Flags: none.

### Q33 — Featured: roles and Preferences (phase 3b)
- Asked: one type with a role param / two types?
- Captured: **One type, `Featured.featured`, params `{role: 'cosplayer' | 'photographer' | 'both'}`**, one mute switch in Preferences, sentence picked by role (`.cosplayer` / `.photographer` / `.both` variant keys; `describeNotification` picks the variant from `params.role` once `role` is added to its variant list). Mutable engagement type (positive news, can be switched off). Someone holding both roles gets one notification with `role: 'both'`.

### Q34 — Backstop (phase 3b)
- Asked: favourites ladder tail OK? remove dead `FeaturedCosplay.tipId`?
- Captured: **Ladder tail confirmed (assumed 50, 100, then every 100). KEEP `FeaturedCosplay.tipId`** (do not remove). Go build phase 3b.
- Flags: dead `tipId` stays (user's call).

## Phase 3b build notes (2026-12-04)
- Built: `dedupeKey` on `notify()` (row id = hash(`key:<dedupeKey>` or `event:<id>`, recipient)); `src/modules/notifications/milestones.ts` + `engagement.ts` (shared rules); declarations `Tip.upvoteMilestone|favouriteMilestone`, `Store.upvoteMilestone|favouriteMilestone`, `Featured.featured`; `engagement-notifier` Lambda (4 streams); named GSIs on Vote (x2), TipFavourite, StoreFavourite; mock hooks; en/nl; unit + lambda tests. Comments now also carry a `dedupeKey`.
- Rule as built: a milestone fires only when the count read right after the write is EXACTLY on the ladder (busy targets can skip one, never double). An up-vote that comes from a down-to-up flip counts (stream MODIFY); an up-vote removed and re-added is covered by the dedupe key while the row exists.
- Unverified until the sandbox deploy: `.name()` on `index()` becomes the real GSI name; Vote/favourite/FeaturedCosplay streams are enabled; filter patterns on `eventName`.

### Q35 — Comment notifications name the page and quote the comment (user request after trying phase 3a)
- Asked (by the user, mid-session): "Somebody responded to a tip of yours" makes no sense: name the tip (or store) and the first words of the comment; for a reply, show WHICH comment was replied to, also with its first words.
- First attempt (reverted): snapshot the title and excerpts into the params. User: "this can still work, right? just fetch it on showing the notification". They were right: Q5's rule stays ("params carry codes and ids, never user-written text").
- Captured (as built): params stay ids (`where`, `commentId`, and `repliedToId` for a reply); the app fetches the words when a row is SHOWN (`useNotificationStore.ensureDetails`, public reads with the default auth): the title / store name, the first words of the comment and of the answered comment (`excerpt.ts`: markdown stripped, a quoted block skipped, 60 / 40 chars; title 60). Sentences `<where>Titled` and `<where>Quoted` (en + nl) are used once the words have arrived; until then, and on a failed read, the plain per-kind sentence shows. A deleted comment shows as `[deleted]`; a changed title is always current; nothing user-written is stored in a notification. The toast waits for the words up to 1.5 s.
- Cost: one small read per page and per comment a shown row names, cached and shared between rows (only rendered rows fetch: the bell's five, the page's list).
