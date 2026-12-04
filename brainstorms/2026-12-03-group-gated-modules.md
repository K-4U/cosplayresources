# Group-gated modules: Brainstorm / Discovery Notes
Date: 2026-12-03 · Goal: Pin down what "modules only visible to members of a specific Cognito group" means, then research whether the app is already built that way and what has to change.

## Starting point (from todo.md, not yet confirmed with the user)
- Todo item "Group-gated modules (visibility boundary, future)": later there will be modules that only members of a specific Cognito group may see (not just Moderator/Admin). Audit the app against that boundary before the first one ships.
- Today visibility is hard-coded per model (`publicApiKey` read + `published`/`deletedAt` checks in the app); Moderator/Admin are special-cased in schema and CASL.
- Surfaces to check: nav/routes, "Go to" actions and shortcuts, lists, detail pages, comments/votes/favourites on gated content, audit log, storage files, Sentry/analytics payloads, e2e mock.
- Decide: one place that says which group sees which module (`src/modules/*`), reused by routing, CASL, backend schema and search.
- Global search must filter hits by the caller's groups from day one (`2026-12-03-global-search.md`).
- Existing modules: comments, featured, news, stores, tips, users.

## Summary / key decisions
- **First use case**: a photographer-only module (content not decided). Group = `photographer`.
- **Membership**: self-selected by the user (onboarding wizard / preferences), not staff-granted.
- **Enforcement (revised after research)**: real Cognito group. Hidden in the app is the contract; API-level enforcement is best effort. **Accepted risk**: direct AppSync/API calls may leak gated content (nothing super secret). Cheap protection where it is free: a gated module's OWN model drops `publicApiKey` read and gets `allow.group(...)`. Self-assignment needs a backend step (Lambda) limited to groups marked self-assignable; that also gives an audit trail.
- **Non-member view**: the module does not exist: no nav, 404 route, no search hits, no shortcuts, no counts.
- **Staff**: Moderator and Admin see (and moderate) every gated module without being in its group.
- **Surfacing**: gated content may appear outside its module (e.g. on a profile) **only when the viewer is also in the group**. So the rule follows the viewer everywhere the data can render, not just the module's routes.
- **Group combinations**: a user can be in several groups; a module can require any-of AND all-of (e.g. photographer AND verified).
- **Group kinds**: both exist. Each group is declared self-selectable (e.g. photographer) or staff-granted (e.g. verified); the self-assign backend step only touches self-selectable ones.
- **Staff unified**: Moderator/Admin are rebuilt on the same group mechanism: they become entries in the group file (admin-assigned only, badge) instead of special cases; what they may do stays declared per module.
- **Modules stay in control (correction)**: `AppModule` (`src/modules/*`, `groupActions`) decides who may do what, and CASL, router, nav and shortcuts keep reading from the modules. The ONE group file defines only the GROUPS themselves: self-assignable or not (Admin/Moderator: admin-assigned only) and the optional badge. It does NOT list which modules a group unlocks.
- **`groupActions` becomes ONE list of rules (decided, Q13)**: `groupActions: [{groups: <expression>, actions: [...]}]`. An expression is a group name, `{and: [...]}`, `{or: [...]}` or `{not: <expr>}`, nested freely. Plain `groups: 'User'` is the simplest expression, so every module has one shape (no mix of group keys and a special block). Rules are additive (union); a gated module simply omits `Unauthenticated` and `User`, which is what makes it invisible to everyone else.
- **Group file per group (so far)**: self-assignable (yes/no), optional badge, and whether membership is public (per group, Q14).
- **Token delay accepted**: group changes show after re-login or token refresh (15 min). Onboarding already signs the user out; a future self-assign UI warns that it takes effect after signing in again (or after ~15 minutes).
- **Leaving**: a user can leave the group (untick in preferences); content they made stays visible to members; owner can't see/edit it until they rejoin.

## Q&A log
### Q1 — Concrete first use case
- Asked: which module would be gated first, and who is in its group?
- Captured: "Thinking a Photographer kinda module. Just something that makes only sense for photographers and when you have that role. I don't know yet exactly." So: group = photographer (a role), module = something only relevant to photographers. Exact module unknown.
- Link to todo.md: "Add a photographer/cosplayer question to the onboarding wizard" + "Show if someone is a photographer/cosplayer on their profile page" -> the photographer flag may be the same thing as the group.
- Flags: exact module content -> user (later)

### Q2 — Who assigns membership
- Asked: who puts someone in the photographer group?
- Captured: **Self-selected** (user picks "I'm a photographer" themselves).
- Consequence (Claude's note): gating is relevance/personalization, not secrecy, since anyone can join. BUT Cognito groups can't be self-assigned by a client; membership needs a backend step (Lambda adding the user to the group), or the "group" is really a profile field, not a Cognito group. Tension with todo wording "Cognito group" -> Q3.

### Q3 — Enforcement level
- Asked: hidden only in the app, or also unreadable on the API for non-members?
- Captured: **Enforced on the API too.** So a real Cognito group + AppSync `allow.groups()` auth rules; self-assignment needs a backend Lambda that only allows allow-listed groups.
- Implications (Claude's note, to verify in research): group claims live in the ID/access token -> change only shows after token refresh; schema rules per model; storage access paths per group; Lambda custom queries (search) must read `event.identity` groups.

### Q4 — What a non-member sees
- Asked: nothing at all, visible-but-locked, or mixed per module?
- Captured: **Nothing at all.** No nav item, route is a 404, no search hits, no shortcuts/"Go to" actions, no counts. The module does not exist for non-members. (Implies: no "join as photographer" teaser in the module itself; where users join is the onboarding wizard / preferences.)

### Q5 — Staff access
- Asked: do Moderators/Admins automatically see and moderate every gated module without being in its group?
- Captured: **Yes, staff see everything.** Staff is a superset of every group.

### Q6 — Leaving the group
- Asked: can a user leave, and what happens to their content?
- Captured: **Can leave; content stays.** Owner loses access to it (they are no longer a member) until they rejoin; members still see it. (Implies: owner-based rules must be combined with the group rule, not replace it.)

### Q7 — Does gated content surface outside its module
- Asked: can gated content appear on a public profile, favourites, featured, news, comments?
- Captured: "Visible on profile only when the person viewing it is ALSO a photographer, for example." So yes, it can appear in non-gated places (profile), but filtered per viewer by group membership. Gating is per item/viewer, not per route.
- Implications (Claude's note): every surface that can render gated data needs the viewer-group filter (profile, favourites, featured, comments/votes on gated items, search, audit log, storage). Comments/votes/favourites on gated items must inherit the gate. Open: does the "is a photographer" badge itself stay public (todo says show on profile)?

### Q8 — Group combinations
- Asked: one group per module, any-of, or all-of too?
- Captured: **Needs all-of too** (option text was "some module may require e.g. photographer AND verified"). Users can be in several groups.
- Implications (Claude's note, to verify in research): Amplify `allow.groups([...])` is any-of only; all-of cannot be expressed in the schema auth rules -> needs a custom authorizer / resolver / a derived combined group (e.g. `photographer-verified`) or a Lambda-side check. Big design decision for the research step.

### Q9 — Self-selected vs staff-granted groups
- Asked: which groups are staff-granted vs self-selected?
- Captured: **Both kinds exist.** Each group declares which kind it is.

### Q10 — Unify staff into the same mechanism
- Asked: rebuild Moderator/Admin special cases on the same group mechanism?
- Captured: **Yes, unify fully.** Consistent with memory: site not live, no legacy clauses, no leftover "on purpose" differences.

### Q11 — Backstop: badges and one definition file
- Asked: anything not yet touched?
- Captured: "If we're gonna move moderator/admin into this. Right now these are assignable by admin only. That is good. But I also want to be able to modify what badge they have, if any. Probably this should all be defined in ONE file, where I can also define if it's self-assignable or not."
- So: Admin/Moderator stay admin-assignable only; every group has an optional, configurable badge; one file defines groups (incl. self-assignable flag).

### Q12 — Correction after the research report (user)
- User: the group file must NOT define which modules a group unlocks. The modules are in control today (they hold `groupActions`, do the CASL, and the router reads from there), and that stays. The file defines groups: self-assignable or not, badge.
- User: self-assigning via a backend Lambda is fine, and makes it easier to audit.
- User: accepts that direct API calls can leak gated content for now (not super secret), unless there is an easy workaround. Reminder to be kept (see todo.md and Open flags).
- User: late group changes are fine; the onboarding signs the user out anyway; a self-assign UI warns that it applies after signing in again (or ~15 minutes).
- Claude's note on the earlier "easy workaround" question: for a gated module's own model it IS easy for a single group (no `publicApiKey`, `allow.group('<Group>')` + Moderator + Admin, same pattern as `Draft`). The remaining leaks are shared models (`Comment`, `Vote`), files behind the one CDN origin, `listGroupMembers`, and all-of.

### Q13 — Shape of `groupActions` (and / or / not)
- Asked (user): can `groupActions` support `or`, and all-of? Option B (explicit block) chosen, then asked how `or` looks, then whether a module can exclude a group (`not`).
- Captured: the whole thing is one rule list, no plain group keys next to a special block (user: the mix made the example unreadable).
  ```ts
  // Today's Tips module, rewritten:
  groupActions: [
    {groups: 'Unauthenticated', actions: ['read']},
    {groups: 'User',            actions: ['create', 'update:own', 'delete:own']},
    {groups: 'Moderator',       actions: ['create', 'update', 'delete']},
  ]
  // Gated module: "Moderator, or (Photographer and Cosplayer)", plus an all-of rule
  groupActions: [
    {groups: {or: ['Moderator', {and: ['Photographer', 'Cosplayer']}]}, actions: ['read', 'create', 'update', 'delete']},
    {groups: {and: ['Photographer', 'Verified']},                       actions: ['update:own']},
  ]
  // A module nobody with the Cosplayer group can enter
  groupActions: [
    {groups: {and: ['User', {not: 'Cosplayer'}]}, actions: ['read', 'create:own']},
    {groups: 'Moderator',                          actions: ['read', 'update', 'delete']},
  ]
  ```
- Why `not` matters: rules are unioned across all of a user's groups and everyone is in `User`, so merely omitting `Cosplayer` excludes nobody.
- Rules of the grammar (Claude's proposal, user agreed to record it):
  - `not` only inside an `and` with at least one positive group (a lone `not` would also match guests); a unit test enforces it.
  - `or` is sugar (two rules already mean "either"); kept so one action list isn't repeated. Cheapest cut if the grammar must shrink.
  - Admin short-circuits to `manage all` (staff sees everything), so Admin wins even over a `not`. Moderator is only excluded when the `not` is on its rule too.
  - Evaluator is ~10 lines, recursive, in `defineAbilityFor` (`src/plugins/ability.ts`).
- Scope: app-side only. The Amplify schema cannot express and/not (and `allow.group()` is any-of), so compound rules fall under the accepted API-leak risk. A user in another allowed group passes any backend rule.
- Change list (new): rewrite the six existing modules' `groupActions` to the list form (mechanical); `AppModule.groupActions` type (recursive expression); `defineAbilityFor` evaluator; `policy-consistency` test reads the list and treats compound expressions as app-only (single-group rules still checked against the schema); unit tests for the grammar (and/or/not, lone-`not` rejected, unknown group names rejected); add `Verified` to the group file when first needed.

### Q14 — Is group membership public
- Asked: is membership (e.g. a Photographer badge) public to everyone?
- Captured: **Per group.** The group file says whether a group's membership is public (e.g. photographer yes, verified maybe no).
- Implications (Claude's note): `listGroupMembers` is public today and returns members of ANY group; it must only answer for groups flagged public (Admin may ask for any). The badge component reads the group file instead of the hard-coded admin/moderator. A non-public group may still gate things, just without a visible badge/list.

### Q15 — Parts of the first gated module
- Asked: comments, votes/favourites, uploaded files?
- Captured: **All three.**
- Implications (Claude's note, to verify when building):
  - Comments: `Comment` needs a link to the new item (new FK, schema change) and stays API-readable (accepted leak). In the app, anything that lists comments across modules (profile comments tab, search later) must filter by the viewer's groups per Q7; the detail-page thread is already behind the gated route.
  - Votes/favourites: `Vote` same (new FK, public read, accepted); favourites are owner-only, but lists that show favourites must drop gated items the viewer can't read (e.g. after leaving the group).
  - Files: new storage prefix with a group rule; the single CDN origin (OAC) would serve it to anyone with the URL unless blocked or signed. Accepted leak unless the easy fix (CDN block, as for `featured/originals`) is cheap when we get there.
  - Deleting/leaving: Q6 said content stays when a user leaves; their own votes/comments/favourites stay too.

### Q16 — How search learns module -> group
- Asked: small map in `amplify/` + sync test, shared file both sides import, or gated types not searchable at first?
- Captured: first answer "Shared file both sides import", then **superseded** (see Q17 below).
- Claude's note: this sits next to "modules stay in control". Proposed reconciliation: the shared file (under `amplify/`, importable from `src/` through the existing `@amplify/...` alias, like `@amplify/auth/groups`) holds the group-expression type, its pure evaluator, and each gated module's READ expression. The module's `groupActions` imports that expression for its `read` rule, so the module still declares its own rules, and the search Lambda uses the same expression and evaluator. Search needs only "may this caller see type X", i.e. the read expression, not every action.

### Q17 — Module stays the only source (supersedes Q16)
- Asked: does a shared read-expression file fit "modules stay in control"?
- Captured: **No, the module stays the only source.** "We're probably making a python lambda of the search anyway."
- So: nothing in `amplify/` is hand-written as a second copy of who may see a module. The search gets its gate DERIVED from the modules: a small script reads each module's read rule from `MODULES` and emits a generated JSON file (e.g. `module -> read expression`) that the search Lambda bundles; a unit test fails when the generated file is stale. A Python Lambda cannot import TypeScript, so search ships its own small evaluator for and/or/not in Python.
- Claude's notes: keep the evaluator honest with one shared fixture file of cases (`groups + expression -> allowed`) run by both the TS unit test and the Python test. The Quarkus/CDK rewrite branch (rest-sync) would be a third evaluator (Java) fed by the same generated JSON and fixtures. The current TS search Lambda's `SOURCE_GROUPS` is replaced by the generated file whichever language it ends up in.

## Research: is the app already built this way? (2026-12-03, read-only audit)
Short answer: **no**. The seeds exist, nothing enforces it.
- Already there: `amplify/auth/groups.ts` lists `Admin, Moderator, User, Cosplayer, Photographer`, so the Cognito groups exist. Nothing assigns Cosplayer/Photographer; they are used nowhere else. Moderator/Admin are assigned by the admin Lambda `setUserGroup` (admin users page, hard-coded to Moderator). `User` is added by post-confirmation.
- Frontend: `AppModule.groupActions` (per module, per group, drives CASL in `src/plugins/ability.ts`) is the nearest thing to "one place"; but `Admin` is hard-coded `manage all`, `Moderator` is hand-listed per module, and `Photographer`/`Cosplayer` have no entries. Router guard (`src/router/index.ts`) uses CASL action/subject meta; nav (`menuItem`), "Go to" (`goTo`) and `useGlobalActions` already check `can('read', module.key)`, so these follow CASL for free.
- Badges: hard-coded admin/moderator only (`useGroupCache` -> `listGroupMembers`, `UserAvatar`, `ProfileInfoCard`, i18n `publicProfile.role.*`).
- Backend schema: group names hard-coded per model; every content model has `allow.publicApiKey().to(['read'])`. `allow.group()` is any-of only, so **all-of cannot be expressed** in schema rules.
- Search Lambda (untracked, `amplify/functions/search/visibility.ts`) already has `SOURCE_GROUPS` (type -> required groups, Admin always passes, Moderator only if listed) -> not unified with staff-sees-everything yet.
- Gaps for gating: `Comment` has fixed foreign keys (storeId/tipId/newsItemId) and public API-key read; `Vote` public read; storage paths are by type, one CDN origin serves everything via OAC (bypasses group rules); `listGroupMembers` is public (reveals group membership of everyone, incl. a future Photographer group); mock `listGroupMembers`/auth mock know groups but nothing else; `policy-consistency` test maps only Unauthenticated/User/Moderator.
- Token claim: access token validity 15 min -> group change visible after a refresh; the app reads groups from the access token at login/route guard.

## Work plan: what the site needs before the first gated module (2026-12-03)
Phases 1 to 3 do not depend on what the photographer module contains, so they can ship first.

### Already free once the rules are right
Nav (`menuItem`), "Go to" (`goTo`), the router guard, Preferences cards, the admin hub and the actions registry all follow CASL (`can('read', module.key)`), so a gated module disappears for non-members without extra work.

### Phase 1: foundation (app side, no schema change)
1. **Group file**: turn `amplify/auth/groups.ts` (a string array today) into one record per group: self-assignable, badge (icon, colour, label key, or none), membership public. `allGroups` stays derived from it, so auth and storage keep importing it. `src/` reads it through the existing `@amplify/...` alias. Admin and Moderator become entries (admin-assigned only).
2. **Rule expressions** (Q13): recursive expression type, a pure evaluator (and/or/not, lone `not` rejected, unknown group rejected), `AppModule.groupActions` becomes a rule list, `defineAbilityFor` becomes one loop (Admin keeps its `manage all` shortcut). Rewrite the six modules (comments, featured, news, stores, tips, users).
3. **Replace hard-coded group names in `src/`** (~35 occurrences in about 12 files: `useAuth` 13, admin users page 6, `App.vue` 5, comments, router, profile pages, settings, `useGroupCache`). Most are really "is staff" questions: turn them into ability checks (`can('delete', 'Comment')`), not group names. `useAuth` keeps only what Sentry's segment needs.
4. **Tests**: grammar unit tests, `ability.test.ts`, `policy-consistency` reads the list (compound expressions are app-only, single-group rules still checked against the schema), mock users for photographer / cosplayer / verified.

### Phase 2: groups as data (people)
5. **Self-assign mutation** (authenticated): only for groups marked self-assignable (never Admin/Moderator), add or leave, writes an `AuditLog` row. `setUserGroup` stays Admin-only and takes any group; the admin users page lists every group, not just Moderator.
6. **Public membership**: `listGroupMembers` answers only for groups flagged public (Admin may ask for any). Known bug to fix on the way: the handler makes one `ListUsersInGroup` call without pagination, and Cognito returns at most 60 users per call (from AWS docs, not re-verified), so a self-assignable group will be truncated. Decision for the build: keep paging Cognito, or let the Lambda write the public groups onto `Profile` (needs read-only field rules like `Comment.deleted`) so badges need no Cognito listing at all.
7. **Badges**: `useGroupCache` returns all public groups of a member, not admin/moderator; `UserAvatar` and `ProfileInfoCard` render badges from the group file (replaces `publicProfile.role.*` i18n).
8. **Profile page**: `memberAbility` is built from `['User', role]`; it needs the viewed member's real public groups. A module tab shows when the owner may create AND the viewer may read (Q7).
9. **Onboarding and Preferences UI**: photographer/cosplayer question in the wizard (already in todo.md), a Preferences card to join or leave, with the note that it applies after signing in again (or ~15 minutes). Profile shows the badge.

### Phase 3: everything that renders data must filter by the viewer
10. One helper, "modules the viewer may read", used by: dashboard cards, the guest landing grid (gated modules set `guestFrontPageComponent: null`), `getDraftTypes()` and the My drafts page, profile tabs, cross-module lists (profile comments tab, favourites), search. Check telemetry (`trackEvent` labels stay fixed words; Sentry user context only carries the primary group) and the audit log (staff only already).

### Phase 4: with the first gated module
11. **Schema**: the module's own model without `publicApiKey`, with `allow.group('<Group>')` plus Moderator and Admin (`Draft` is the pattern); new foreign keys on `Comment` and `Vote` (accepted leak); a gated storage prefix and a CDN block (as for `featured/originals`) if cheap.
12. **Search**: a script emits `module -> read expression` as JSON from `MODULES`; the search Lambda (probably Python) bundles it and has its own and/or/not evaluator; one shared fixture file of cases run by the TS and the Python tests; a test fails when the generated JSON is stale. `SOURCE_GROUPS` in `visibility.ts` goes away.
13. **e2e**: gated-module specs for guest, plain user, photographer, cosplayer (excluded), moderator, admin; mock gets the self-assign mutation and the public-membership rule.
14. **rest-sync**: port to the Quarkus branch (group file, Java evaluator fed by the same JSON and fixtures, self-assign endpoint, member listing).

## Open flags (pending input)
- Exact content of the first photographer module -> user (later)
- REMINDER (accepted risk): gated content can be read by calling the API directly (public API key on shared models such as `Comment`/`Vote`, CDN for files, public `listGroupMembers`). Revisit before a gated module holds anything sensitive -> user
- (All-of declaration: resolved by Q13, rule list with and/or/not.)
- Search Lambda is probably going to be rewritten in Python: the generated read-gate file and a Python evaluator (and/or/not) are part of that build -> search build
