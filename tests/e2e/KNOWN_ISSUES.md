# Known issues found by the tests

> Fix plan and decisions (2026-11-29): `brainstorms/2026-11-29-known-issues-fix-plan.md`. Decided so far: UserSettings -> owner only (done: replaced by the owner-only `ModuleSettings` model, 2026-11-30); `checkAvailability` stays (accepted risk); moderators get NO edit/delete on other people's profiles; unpublished tips/news -> app-level 404 (API-level privacy deferred to the tip draft rewrite); non-owner edit pages -> 403; breached password -> warn + "use anyway"; avatar skip -> finishes with the default avatar; a11y: heart, menus, chips, news cards. `listGroupMembers` is Admin-only since 2026-12-09: a security audit found `allow.publicApiKey(), allow.group('Admin')` was an OR, not a scope check, so anyone could list any Cognito group's members (including `User`). Badges/pills now read `Profile.publicGroups`, mirrored by `setUserGroup`/`setOwnGroup`.

A test that encodes the INTENDED behaviour but is parked (`test.fixme` in Playwright, `it.fails` in Vitest) because the
app does not do that yet. Remove the marker when the app is fixed (`it.fails` turns red by itself when that happens).

| Where | Intended behaviour | What happens today | Decision needed |
|-------|--------------------|--------------------|-----------------|
| `src/modules/stores/views/[slug]/index.vue` ("..." menu, used by `openStoreMenu` in `helpers/contributeStores.ts`) | The Edit / Delete menu button has an accessible name and its entries are `menuitem`s | The `mdi:dots-vertical` button has no name; the tests find it as the closed button with a popup (`aria-expanded=false`) and the entries as a link "Edit" and a list item "Delete". Works, but a screen-reader user hears an unnamed button | Add `:aria-label` to the menu button, `role="menuitem"` entries |
| `src/testing/e2e-mock/state.ts` + `auth.ts` (mock gap, not an app bug) | Members `cosplayer` / `maker2` and every mock sign-up are in the Cognito group `User`, as the post-authentication Lambda does in production | They have `groups: []`, so the app gives them guest-level rights: they get /403 on `/stores/add`; every member flow in `journey-contribute-stores.spec.ts` skips itself (`fixme`, "NEEDS MOCK") until the mock adds `groups: ['User']`. Side effect: `mock-stores-tips.spec.ts` "store edit route blocks signed user" and `mock-crud-ownership.spec.ts` ("another user cannot edit it") pass today only because members have no rights at all | Mock change (see MOCK_CHANGES.md once made) |
| `tests/e2e/journey-browse.spec.ts` (tip detail: "the owner can open their own draft") | A member opens their own draft tip | Same mock gap as the `groups: []` row above: the member has no `update:own` right, so the app treats the draft as foreign and sends them to `/tips`; the test is `fixme` ("NEEDS MOCK") | Mock: put `cosplayer` / `maker2` in group `User` |
| `src/testing/e2e-mock/data.ts` `list` (mock gap) | `list({authMode: 'userPool'})` on an `owner`-auth model returns only the caller's own records | The mock ignores `authMode`, so the store detail page (`Vote.list` with `userPool`) sees every vote of the store as the visitor's own; recommending a store that already has votes deletes them all. `journey-browse.spec.ts` therefore recommends on a store without votes | Mock: scope `owner`-rule models by `authMode` |
| `tests/e2e/journey-join-signin.spec.ts` (sign-up avatar step: "I'll do this later") | The skip button finishes the sign-up like "Finish setup" with the default avatar | `skipAvatarStep()` calls `nextStep()`, which has no branch for step 5, so nothing happens and the wizard stays on the avatar step. Test is `fixme` | Make the skip button call `handleFinish(true)` |
| `tests/e2e/journey-contribute-tips.spec.ts` (mock gap, same cause as the `groups: []` row above) | Members and moderators are in the Cognito group `User` (moderator: `['User','Moderator']`), as in production | 37 tests (add a tip as member, comments/edit/delete as member, `signInRequiringMember`) park themselves at run time (`fixme`, "NEEDS MOCK") until `cosplayer` / `maker2` have `groups: ['User']` and `moderator` has `['User','Moderator']`; moderator flows that need no `User` right (add/edit/delete tips, edit/delete comments) already run. Verified green on a private copy of the repo with exactly that mock change. Side effect to expect when the mock is changed: `mock-stores-tips.spec.ts` "tip edit route blocks signed user" and `mock-crud-ownership.spec.ts` "other user cannot open edit route" then no longer end on `/403` (the route guard cannot see ownership, next row) | Mock change (apply, then fix those two specs) |
| `src/modules/tips/views/[slug]/index.vue` (tip "..." menu) and `src/modules/tips/components/CommentTypeSelector.vue` | Menu entries and comment-type chips are selectable by role (`menuitem`, `radio`/`option`) | "Delete" in the tip menu is a plain list item (found as `listitem` with text, helper `tipMenuDelete`), "Edit" is a `link`, and the General/Question/Suggestion/Warning chips of the comment editor have no role at all (found by text). Works, but a screen-reader user cannot tell they are controls | `role="menuitem"` on the menu entries, `role="radio"` (or a labelled group) on the chips |
| `amplify/modules/stores/functions/fetch-url-metadata/src/handler.ts` (`faviconUrl`), shown by `StoreGridItem`, `StoreListItem`, `SearchHitRow`, ... | A visitor's browser only talks to the site itself (`no-third-party-requests.spec.ts`) | A store's favicon is stored as a URL on the store's own site (`<origin>/favicon.ico` or its `<link rel=icon>`), so every visitor who sees the store requests it from there and tells that site their IP address and that they browse CosplayResources. The spec allows the seeded stub host `favicons.test` for now | Copy the favicon to the CDN when the store is saved (Lambda), show that copy; then remove `favicons.test` from the spec's allow-list |

## Decisions made 2026-11-29 that the app does not follow yet

| Decision | What the app does today |
|----------|-------------------------|
| Unpublished tips and news are also **private on the API**, not just hidden in the app | DEFERRED to the planned tip draft rewrite (`todo.md`): every Tip/NewsItem row has public API-key read, so drafts are fetchable by anyone calling AppSync. `it.todo` placeholders in `tests/unit/schema-auth.test.ts` |

## Resolved

- 2026-12-03: unpublished tips and news answer 404 for everyone who may not edit them; the edit pages of a tip, store or profile you may not edit answer `/403`; moderators have no edit/delete on other people's profiles (policy and unit tests); the compact store heart has an accessible name; the mock knows `le`/`lt`/`ge`/`gt` and `forceUrlMetadataFailure`. All their specs run (`policy-decisions.spec.ts`).
- Works as intended (2026-12-03): a breached password only **warns** at sign-up ("Seen in N data breaches"), it does not block "Next". `journey-join-signin.spec.ts` asserts the warning and that the wizard goes on.

- Mock members were in no Cognito group (`groups: []`), which switched off ~100 member tests. Fixed 2026-11-29 in `src/testing/e2e-mock/state.ts` + `auth.ts` (see `MOCK_CHANGES.md`); the three "mock gap" rows above that describe it, and the browse "owner can open their own draft" row, are obsolete.

## Policy questions raised while writing the schema test (current behaviour is asserted as-is until decided)

| Where | Observation |
|-------|-------------|
| `checkAvailability` query | `publicApiKey` by design (sign-up), but it lets anyone test whether a username or email exists. |

## Layout observations (not parked tests, just worth knowing)

- On a phone-width screen the sign-up and add-tip wizards' step indicators have 80px hit areas on a ~69px pitch, so neighbouring steps' tap areas overlap by ~11px (the icons themselves look fine). `layout.spec.ts` ignores `.v-stepper-item` for that reason.
