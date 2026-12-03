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
- Maybe replace direct delete with a "Request deletion" (stores and tips; today there is a direct Delete on the tip edit page and in the store detail menu):
  - Decide who can still delete directly (Admin/Moderator?) and where requests land (admin queue?)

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
  - The emails still load Google Fonts (`amplify/shared/email-builder.ts`): switch to fonts that need no request.

### Admin:
  - Dashboard with some nice metrics about the side
  - Admin/moderator should have the ability to hide stores for a bit, pending approval/moderation.

## User info:
 - Add a photographer/cosplayer question to the onboarding wizard
 - Show if someone is a photographer/cosplayer on their profile page

## Keyboard shortcuts / quick actions:
 - Done: one action registry (`src/composables/useActionRegistry.ts`) behind everything; see "Actions and keyboard shortcuts" in the frontend instructions. Ctrl/Cmd+K and `.` open the actions dialog, `?` the cheat sheet.
 - Done: `E` edit and `F` favourite on tip and store detail pages (plus Delete, Retake screenshot, Back as actions); `/` search, view toggle, clear filters and Add on the list pages.
 - Done: editors (tips, stores, news): Ctrl/Cmd+S saves the draft, `P` publishes after a confirm, Unpublish, Discard, Back.
 - Decided against: Esc to go back (Esc keeps closing things). Not now: `G` then `T`/`S` (the dialog's "Go to" covers it).
 - Still to give actions: profile edit, preferences, admin pages (lists, tag/material editors, featured, audit log), news list/detail, "Show draft" on the editors, My drafts, comments (reply, delete).
 - Open: Ctrl/Cmd+S while "nothing to save" lets the browser's save-page dialog open (the key is left alone when greyed out). Decide whether Ctrl/Cmd+S should always be swallowed on editors.

## Technical:
 - Track how much storage a user uses
 - Implement a storage quota system for users
 - Implement a way to see how often something gets viewed. Maybe google analytics? Does Sentry/Amazon have something for this?
 - When clicking 'show all tips' there should be a filter with the materials selected
 - Maybe add OR filters to materials for that

