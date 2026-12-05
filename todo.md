### Todo:

- Playwright testing without backend deployment.
- Look at displaying information on mobile phones in a different way (instead of the desktop layout stacked into one column).
- Move these pages to the new layout:
  - Website (store) add/edit
  - Profile page
  - Profile edit
  - Settings
  - Sign-up page
  - Sign-in page
- Add a footer with some links to the website, social media, and contact information.
- Maybe replace direct delete with a "Request deletion" (stores and tips; today there is a direct Delete on the tip edit page and in the store detail menu):
  - Decide who can still delete directly (Admin/Moderator?) and where requests land (admin queue?)

### Group-gated modules (visibility boundary, future):

- Later there will be modules that only members of a specific Cognito group may see (not just Moderator/Admin). Audit the current app against that boundary before the first one ships; nobody wrote this rule down before.
  - Today visibility is hard-coded per model: `publicApiKey` read + `published`/`deletedAt` checks in the app; Moderator/Admin groups are special-cased in the schema and in CASL.
  - Check: nav/routes, "Go to" actions and shortcuts, lists, detail pages, comments/votes/favourites on gated content, audit log, storage files, Sentry/analytics payloads, e2e mock.
  - Decide: one place that says which group sees which module (module definition, `src/modules/*`), reused by routing, CASL, the backend schema and search.
  - Search (`brainstorms/2026-12-03-global-search.md`) must filter hits by the caller's groups from day one.
  - Decisions so far: `brainstorms/2026-12-03-group-gated-modules.md` (modules stay in control; `groupActions` becomes one rule list with and/or/not; one group file defines self-assignable + badge; self-assign via Lambda).
  - REMINDER, accepted risk: gated content may leak through direct API calls (shared `Comment`/`Vote` public read, CDN, public `listGroupMembers`). Fine while nothing sensitive; revisit before it is.

### API behind Cloudflare (parked, cheaper than AWS WAF; `brainstorms/2026-12-03-global-search.md`):

- Today the app calls the AppSync default endpoint straight from `amplify_outputs.json`; nothing on the API is rate limited except what the search Lambda will do itself.
- Idea: AppSync custom domain (`api.cosplayresources.nl`, ACM cert in us-east-1, main only, like the Cognito domain), proxied through Cloudflare, Amplify client pointed at it, Cloudflare rate-limiting rule (Free plan: 1 rule, 10 s window; Pro: 2 rules, up to 1 min; check which plan the zone is on).
- The default AppSync endpoint cannot be disabled and its URL + API key are in the frontend bundle, so a Cloudflare limit alone can be bypassed. Hard gate: Cloudflare adds a secret header (Transform rule) and Lambdas reject guest calls without it (search first).
- Compare with AWS WAF on the AppSync API: about $6-7/month on `main` only ($5 web ACL + $1 rule + $0.60 per million requests, eu-central-1).

### From brainstorms (not built yet):

- User-created tags + admin tag management (`brainstorms/2026-11-20-user-created-tags-and-admin-tag-management.md`):
  - `createTag`, `mergeTags`, `deleteTagForce`, `tagUsage` mutations + Lambdas
  - `creatable` TagSelector (create on submit) for stores and tips
  - Merge / force-delete dialogs in TagTreeEditor, audit log entries, Moderator access
- Tip working copy vs published version (`brainstorms/2026-11-28-tip-draft-vs-published-editing.md`): new branch, `draft` field on `Tip`, three-way leave dialog, detail-page banner, rest-sync
  This should also work for stores and profile changes.
  Also decide how unpublished content becomes PRIVATE ON THE API, not just hidden in the app (decision 2026-11-29): today every `Tip` and `NewsItem` row has `publicApiKey` read, so a draft is fetchable by anyone calling AppSync directly; Amplify auth rules cannot filter on `published`, so this needs a storage change (draft model/field or custom resolver). Placeholders: `it.todo` in `tests/unit/schema-auth.test.ts`; ledger row in `tests/e2e/KNOWN_ISSUES.md`. The app-level 404 for unpublished tips/news ships earlier, in the known-issues fix branch.
- Add-tip wizard leave warning (same brainstorm, "Addition"): approve NL/EN wording first
- Vuetify Sass variables pass (`brainstorms/vuetify-sass-variables-plan.md`): own branch `chore/vuetify-sass-theme`
- SES: request production access (still sandbox); later: bounce/complaint handling, email localisation
- Later: evaluate Reka UI after the Sass pass

### Privacy and cookies:

- Cookie banner: find out whether we need one, and what it has to cover. Start with an inventory of what the app loads and stores:
  - Third-party requests from the browser: Iconify API (icons), unpkg (markdown editor scripts), Cloudflare Turnstile (sign-up), Sentry (production on `main` only), Google/Discord (only when someone picks that sign-in). Fonts now come from our own host (done).
  - Social links on profiles: check they are plain outbound links with no embeds or widgets (a plain link does not set cookies by itself).
  - What we store in the browser: sign-in tokens and preferences (likely "strictly necessary"). Re-check if we add view counts or analytics (see "Technical" below).
  - Decide: a banner, or remove the calls so none is needed (bundle the icons, host the editor scripts ourselves).
  - The emails still load Google Fonts (`amplify/users/email-builder.ts`): switch to fonts that need no request.

### Admin:
  - Dashboard with some nice metrics about the site
  - Admin/moderator should have the ability to hide stores for a bit, pending approval/moderation.

## User info:
 - Add a photographer/cosplayer question to the onboarding wizard
 - Show if someone is a photographer/cosplayer on their profile page

## Keyboard shortcuts / quick actions:
 - Still to give actions: admin tag editors (`tip-tags`, store `tags`), admin users list; sign-in / sign-up pages (probably none).

## Technical:
 - Track how much storage a user uses
 - Implement a storage quota system for users
 - Implement a way to see how often something gets viewed. Maybe google analytics? Does Sentry/Amazon have something for this?
 - When clicking 'show all tips' there should be a filter with the materials selected
 - Maybe add OR filters to materials for that
 - Add email identity dns records

