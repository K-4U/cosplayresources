### Next: layouts and visual polish

- Review mobile layouts: present information for phones rather than stacking the desktop layout into one column.

### Todo:

- Maybe replace direct delete with a "Request deletion" (stores and tips; today there is a direct Delete on the tip edit page and in the store detail menu):
  - Decide who can still delete directly (Admin/Moderator?) and where requests land (admin queue?)

- MFA: the user pool has `mfa_configuration: NONE` today. Offer MFA (TOTP; SMS costs money), at least for Admin/Moderator.
  - Found in the 2026-12-09 security audit; staff accounts are identifiable by badge, so they are the likely target.
  - Decide: optional for everyone vs required for staff, recovery flow, and the effect on the passwordless re-auth after linking a federated identity (`verify-auth-challenge-response`).

### Filters: grey out options with no matches (after launch):

- Every facet option that matches no item is shown greyed out, built once in the generic filter system (`src/composables/filterFacetEngine.ts`, `src/components/filters/`) for both stores and tips, not per page.
  - Blocker: lists are filtered on the server and loaded 12 at a time, so the browser cannot know what exists. Needs `valuesOf(item)` on every facet engine (incl. the skill-level max-level facet) and one slim load of the full set.
  - Sizes: A = greyed only, whole-dataset zero (about 6 files); B = zero and counts that follow the other active filters, lists stay server-paged (about 10-12 files, recommended); C = all filtering in the browser, one source of truth (15-20 files, rest-sync needed because the Amplify data calls change).
  - UX agent advice: grey in place, do not move to the bottom (price, shipping and skill orderings carry meaning); count ignores the facet's own selection; a selected option is never disabled; `aria-disabled` with a described reason, 4.5:1 contrast, count as text, one polite live region; skip single-choice quick filters and Physical/Web store.
  - Decide: order (grey in place or move to bottom), faceted or whole-dataset zero, counts yes/no, A/B/C.

### Group-gated modules (visibility boundary, future):

- Later there will be modules that only members of a specific Cognito group may see (not just Moderator/Admin). Audit the current app against that boundary before the first one ships; nobody wrote this rule down before.
  - Today visibility is hard-coded per model: `publicApiKey` read + `published`/`deletedAt` checks in the app; Moderator/Admin groups are special-cased in the schema and in CASL.
  - Check: nav/routes, "Go to" actions and shortcuts, lists, detail pages, comments/votes/favourites on gated content, audit log, storage files, Sentry/analytics payloads, e2e mock.
  - Decide: one place that says which group sees which module (module definition, `src/modules/*`), reused by routing, CASL, the backend schema and search.
  - Search (`brainstorms/2026-12-03-global-search.md`) must filter hits by the caller's groups before gated modules ship.
  - Decisions so far: `brainstorms/2026-12-03-group-gated-modules.md` (modules stay in control; `groupActions` becomes one rule list with and/or/not; one group file defines self-assignable + badge; self-assign via Lambda).
  - REMINDER, accepted risk: gated content may leak through direct API calls (shared `Comment`/`Vote` public read, CDN). Fine while nothing sensitive; revisit before it is. (`listGroupMembers` is no longer part of this list: fixed 2026-12-09, Admin-only, badges read `Profile.publicGroups` instead.)

### API behind Cloudflare (parked, cheaper than AWS WAF; `brainstorms/2026-12-03-global-search.md`):

- Today the app calls the AppSync default endpoint straight from `amplify_outputs.json`; search has its own rate limiting.
- Idea: AppSync custom domain (`api.cosplayresources.nl`, ACM cert in us-east-1, main only, like the Cognito domain), proxied through Cloudflare, Amplify client pointed at it, Cloudflare rate-limiting rule (Free plan: 1 rule, 10 s window; Pro: 2 rules, up to 1 min; check which plan the zone is on).
- The default AppSync endpoint cannot be disabled and its URL + API key are in the frontend bundle, so a Cloudflare limit alone can be bypassed. Hard gate: Cloudflare adds a secret header (Transform rule) and Lambdas reject guest calls without it (search first).
- Compare with AWS WAF on the AppSync API: about $6-7/month on `main` only ($5 web ACL + $1 rule + $0.60 per million requests, eu-central-1).

### From brainstorms:

- User-created tags + admin tag management (`brainstorms/2026-11-20-user-created-tags-and-admin-tag-management.md`): tag creation in store and tip pickers exists, but currently writes directly to the model.
  - Replace direct creation with a validating, slug-deduplicating `createTag` Lambda; create pending tags on form submit.
  - Add server-side `mergeTags`, `deleteTagForce` and `tagUsage`, plus merge / force-delete dialogs, audit entries and Moderator access.
- Extend the generic draft system to profile changes; tips, stores and news already use it (`brainstorms/2026-12-01-generic-draft-system.md`).
  - Review NL/EN wording for drafts and the add-tip wizard leave warning.
  - Known accepted gap: once-published content taken offline can still be read through the public API; never-published drafts use the private `Draft` model. See the generic draft brainstorm and `tests/e2e/KNOWN_ISSUES.md`.
- Vuetify Sass variables pass (`brainstorms/vuetify-sass-variables-plan.md`): own branch `chore/vuetify-sass-theme`
- SES: request production access (still sandbox); later: bounce/complaint handling, email localisation
- Later: evaluate Reka UI after the Sass pass

### Privacy and cookies:

- No site-wide consent banner at launch, per `brainstorms/2026-12-04-footer-and-cookie-notice.md`; revisit if tracking or other consent-requiring services are added.
- Before going live: remove Sentry Session Replay (`replayIntegration` in `src/plugins/sentry.ts`) or add consent for it (Telecommunicatiewet art. 11.7a). It is on during the beta only; the feedback widget links reports to the replay, so keep or drop that with it. Also check the cookies page text.
- The emails still load Google Fonts (`amplify/modules/users/email-builder.ts`): switch to fonts that need no request.

### Admin:
  - Decide whether existing moderator unpublish and store reporting cover temporarily hiding stores pending moderation.

## User info:

## Keyboard shortcuts / quick actions:
 - Still to give actions: admin tag editors (`tip-tags`, store `tags`), admin users list; sign-in / sign-up pages (probably none).

## Technical:
 - Track how much storage a user uses
 - Implement a storage quota system for users
 - Implement per-item view counts. CloudWatch RUM is configured for page-level analytics; decide how item counts should work and reassess privacy implications.
 - When clicking 'show all tips' there should be a filter with the materials selected
 - Maybe add OR filters to materials for that
 - Add a admin/mod method to hide a store screenshot.
 
