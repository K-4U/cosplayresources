# Known issues: what to fix in a separate branch
Date: 2026-11-29 · Goal: decide per known issue (found by the new tests, listed in tests/e2e/KNOWN_ISSUES.md) whether to fix it, how, and in what order, so the fixes can be done on a separate branch. When a fix lands, its parked test (`test.fixme` / `it.fails`) is un-parked in the same branch.

## Summary / key decisions
(updated as we go)

## Issue inventory (from KNOWN_ISSUES.md, 2026-11-29)
Backend access rules (amplify/, needs sandbox deploy + rest-sync port): UserSettings publicly readable; listGroupMembers public; checkAvailability lets anyone probe usernames/emails (by design); Moderator cannot edit/delete Profile (UI + confirmed policy say they can).
Behaviour decisions already made (404/403): unpublished tip by URL -> 404 (today redirects to list); unpublished news by URL -> 404 (today readable); non-owner on edit page of tip/store/profile -> 403 (today silent redirect).
Sign-up: breached password only warns, account still created (intended: blocked); avatar step "I'll do this later" does nothing.
Accessibility: store favourite heart has no accessible name; store "..." menu is an unnamed icon button with entries that are not menuitems; tip "..." menu entries and comment-type chips have no roles.
Unverified: skeleton cards that never go away at the bottom of tips/stores/news lists in the mock (real app or mock gap?).
Mock/test-infra gaps (not app bugs, handled with the tests): applyFilter ops le/lt/ge/gt, authMode ignored, no unreachable-URL flag, CDN assets in functional specs.

## Q&A log

## Open flags (pending input)
### Q1: Which groups go into the fix branch
- Captured: **All four groups:** backend access rules, 404/403 behaviour, sign-up bugs, accessibility labels. Mock/test-infra gaps ride along with the tests. Each group gets detailed per-issue questions.
### Q2: Backend access rules (cluster A)
- Facts found: UserSettings is only read/written by its owner with `authMode: 'userPool'` (src/stores/settings.ts, useSignupFlow.ts) -> the public read is unused. `listGroupMembers` is used by `useGroupCache` for Admin/Moderator badges shown to everyone, and by admin users page.
- **UserSettings: FIX** -> remove `allow.publicApiKey().to(['read'])`, owner + Admin only (amplify/data/resource.ts; needs sandbox deploy by the user + rest-sync port). Update the schema-auth test table + comment.
- **listGroupMembers: KEEP PUBLIC, mark as intended** (badges for guests). No code change; update the comment in `tests/unit/schema-auth.test.ts` and the ledger.
- **checkAvailability: KEEP, accept the risk** (sign-up needs it, Turnstile protects sign-up). No code change; ledger: intended. Rate limiting explicitly NOT in scope.
- **Moderator + profiles: NEITHER edit nor delete** (user chose "Neither"). This CHANGES the earlier confirmed policy (Q5 in the test-suite notes: "moderator edit/delete any comment/profile" -> now comments only). Work: remove `Moderator: ['update', 'delete']` from `src/modules/users/index.ts` groupActions; update `tests/unit/ability.test.ts` (User subject: moderator = own only like a member), `schema-auth.test.ts` (Profile moderator no longer a known deviation), `policy-consistency.test.ts` (drop KNOWN_GAP for User/Moderator), and any e2e test that expects moderator profile editing. Backend Profile rules need no change.

### Q3: How private must unpublished tips/news be?
- Asked: app-level 404 only vs truly private on the API too.
- Captured: User wants **truly private on the API too, but as part of the already planned draft rewrite** (brainstorms/2026-11-28-tip-draft-vs-published-editing.md, todo.md). So: **this fix branch ships the app-level 404 only**; API-level privacy is added to that rewrite's plan (done: appended to the brainstorm + a note in todo.md) and **marked in the tests** (`it.todo` x3 in tests/unit/schema-auth.test.ts under "DEFERRED: draft rewrite"; row in KNOWN_ISSUES.md).

### Q4: Sign-up bugs
- Breached password: user chose **warn, but allow "use anyway"** (NOT the hard block I recommended). So: keep the warning; add an explicit confirmation control ("use this password anyway"); Next/Finish stays blocked until the user confirms; if the breach-check service is unreachable sign-up proceeds (fail open, as today). **This reverses the earlier contract** ("breached password blocked", Q16 of the test-suite notes). Parked test `journey-join-signin.spec.ts` "a password that was seen in a data breach cannot be used" must be REWRITTEN to: warning shown, cannot proceed without confirming, can proceed after confirming (account created). Files: `src/modules/users/components/signup/Step4Password.vue`, `useSignupFlow.ts` (`nextStep`).
- Avatar "I'll do this later": **finish sign-up with the default avatar** (same as "Finish setup" without a picture). `skipAvatarStep()` calls `nextStep()` which has no step-5 branch. Parked test already expects this: un-park.

### Q5: Accessibility scope
- Captured: **The three things + news cards.** Store favourite heart (accessible name, strings exist in `stores.favourite*`), both "..." menus (named button, entries as real menu items: store `src/modules/stores/views/[id]/index.vue`, tip `src/modules/tips/views/[id]/index.vue`), comment-type chips (`CommentTypeSelector.vue`: radio/option semantics), AND make the news list cards real links (today a `v-card` with `@click`, not keyboard-operable). Comments' role/label sweep and other icon-only buttons are NOT in scope.

### Q6: Sequencing
- Captured: **Commit the test suite first.** User commits this checkout's work (test suite, CI, reporting, Dependabot grouping) on its own branch/PR. Claude then runs the fixes in a fresh session in its own worktree branched from that commit, so the fix branch holds only the fixes and un-parked tests. Claude never commits (CLAUDE.md rule); the user commits.

## Summary / key decisions
- **In scope (all four groups):** backend rules, 404/403, sign-up bugs, accessibility.
- **Backend:** UserSettings -> owner + Admin only (FIX). listGroupMembers stays public (intended, badges). checkAvailability stays (accepted risk, no rate limiting). Moderators: NO edit/delete on other people's profiles (policy change vs earlier Q5).
- **Unpublished:** app-level 404 for tips + news NOW; API-level privacy DEFERRED to the tip draft rewrite (added to its brainstorm + todo.md; `it.todo` x3 + ledger row in the tests).
- **403:** non-owner on edit page of tip / store / profile -> /403.
- **Sign-up:** breached password = warn + explicit "use anyway" (not a hard block; fail open if service unreachable); avatar "I'll do this later" finishes sign-up with the default avatar.
- **A11y:** heart label, both "..." menus, comment-type chips, news cards as real links. Nothing broader.

## FIX PLAN (ordered; each step ends green: `npm run test:unit`, e2e, build)
1. **Policy alignment: moderators and profiles.** Remove `Moderator: ['update', 'delete']` from `src/modules/users/index.ts` groupActions. Update `tests/unit/ability.test.ts` (User subject: moderator = same as a member, own only; fix the header comment), `tests/unit/schema-auth.test.ts` (Profile: remove `known` moderator deviation, expect moderator `['create','read']` like a member), `tests/unit/policy-consistency.test.ts` (delete KNOWN_GAP for `User/Moderator/*`). Check e2e for any moderator-edits-profile expectation. No deploy.
2. **404 for unpublished tips and news.** Tip detail view: draft not visible to the viewer -> render the existing 404 ("Page not found") instead of redirecting to /tips (owner, moderators, admins still open it). `src/modules/news/views/[id].vue`: add the published check -> 404 for everyone except moderators/admins. Un-park the 4 tests in `tests/e2e/policy-decisions.spec.ts` (draft + unpublished news, guest and user2); `journey-browse` "never sees the draft" stays valid.
3. **403 for non-owner edit pages.** Tip edit, store edit, profile edit: after the item loads, a viewer without update right on THAT item is sent to /403 (route guard cannot see ownership; do it in the views or a shared ownership guard). Un-park the 3 tests in `policy-decisions.spec.ts` and the `journey-contribute-tips` fixme "a member who is not the author is sent to /403"; tighten the loosened `(403|detail)` assertions in `journey-contribute-stores.spec.ts`, `journey-contribute-tips.spec.ts`, `mock-stores-tips.spec.ts`, `mock-crud-ownership.spec.ts` to `/403`.
4. **Sign-up.** (a) `skipAvatarStep()` / `nextStep()` step-5 branch -> finish sign-up with the default avatar; un-park `journey-join-signin.spec.ts` "I'll do this later...". (b) Breached password: keep the warning, add a "use this password anyway" confirmation (NL + EN copy in `src/locales/en.json` / `nl.json`; the user must approve the wording first, as for other new copy); Next stays blocked until confirmed; fail open if the breach service is unreachable. REWRITE the parked test to: warning shown, cannot continue unconfirmed, can continue after confirming and the account works. Files: `Step4Password.vue`, `useSignupFlow.ts`.
5. **Accessibility.** `StoreFavouriteButton.vue` (compact): accessible name from `stores.favourite*`. Store and tip "..." menus: named trigger, entries as `menuitem`s. `CommentTypeSelector.vue`: radio/option semantics. News list cards: real links (keyboard-operable). Un-park the 2 favourite tests (`journey-browse` store favourite, `journey-contribute-stores` favourite from detail), simplify `openStoreMenu`/`tipMenuDelete` helpers. News cards as links may change the look: run the "Update visual baselines" workflow if the visual check turns red.
6. **Backend: UserSettings rule** (`amplify/data/resource.ts`): remove `allow.publicApiKey().to(['read'])`. Update `tests/unit/schema-auth.test.ts` (`UserSettings` guest = none) and drop the "REVIEW" comment. **Steps only the user can do:** deploy the sandbox (`npx ampx sandbox`), then run the `rest-sync` agent after the commit lands on main (CLAUDE.md rule).
7. **Test-infra ride-alongs (mock; log each in `tests/e2e/MOCK_CHANGES.md` for rest-sync):** `applyFilter` operators `le/lt/ge/gt` (un-park skill-level filter test), honour `authMode: 'userPool'` on owner-auth models (so recommending a store that already has votes no longer deletes them all), a `forceUrlMetadataFailure` flag (un-park "an address the lookup cannot read"), investigate the never-ending skeleton cards at the bottom of the tips/stores/news lists (real app or mock?).
8. **Ledger + docs:** mark `listGroupMembers` and `checkAvailability` as intended in `tests/e2e/KNOWN_ISSUES.md` and the `schema-auth.test.ts` comments; remove resolved rows; update `tests/e2e/README.md` / ability docs for the moderator policy change.

## Open flags (pending input)
- Skeleton cards at the bottom of the tips/stores/news lists: does the LIVE site show them? -> user (decides whether step 7 is an app fix or a mock fix)
- Wording of the "use this password anyway" control and warning (NL + EN) -> user approval before step 4b
- Sandbox deploy for step 6 and rest-sync after merge -> user
- Before the fix session can start: the user commits the current checkout (test suite, CI, reporting, Dependabot grouping)
- The user may want other issues considered that are not in KNOWN_ISSUES.md ("anything we haven't touched?")
