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
- Add-tip wizard leave warning (same brainstorm, "Addition"): approve NL/EN wording first
- Vuetify Sass variables pass (`brainstorms/vuetify-sass-variables-plan.md`): own branch `chore/vuetify-sass-theme`
- Merge the V1.2 decisions into DESIGN.md (`brainstorms/2026-11-26-design-md-stitch-vs-local.md`):
  - Then fix code: `v-card` elevation/radius, white card surface, `.tactile-card`
  - Check `.github/copilot-instructions.md` mirror
- SES: request production access (still sandbox); later: bounce/complaint handling, email localisation
- Later: evaluate Reka UI after the Sass pass

### Admin:
  - Dashboard with some nice metrics about the side
  - Admin/moderator should have the ability to hide stores for a bit, pending approval/moderation.

## User info:
 - Add a photographer/cosplayer question to the onboarding wizard
 - Show if someone is a photographer/cosplayer on their profile page

## Technical:
 - Track how much storage a user uses
 - Implement a storage quota system for users
 - Implement a way to see how often something gets viewed. Maybe google analytics? Does Sentry/Amazon have something for this?
