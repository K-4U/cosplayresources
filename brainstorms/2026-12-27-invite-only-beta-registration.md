# Invite-only registration during beta: Brainstorm / Discovery Notes
Date: 2026-12-27 · Goal: decide how registration becomes invite-only during the beta (admin-generated codes), without being invasive and easy to remove afterwards.

## Starting point (user's words, paraphrased)
- Amplify basic auth breaks direct URLs, user does not understand why.
- Wants invite-only registration instead, with an admin menu to generate invite codes.
- Not invasive; only during the beta period.
- Asked for input from the UX agent and Impeccable.

## Findings from the code
- **Why basic auth breaks direct URLs**: `/tips/<id>`, `/stores/<id>`, `/news/<id>`, `/profile/<username>` are proxied to the link-preview Lambda. It fetches `https://www.cosplayresources.nl/index.html` without credentials, basic auth answers 401 (checked live 2026-12-27), and without a cached copy the Lambda answers 502 "Probeer het zo nog eens."
- `LINK_PREVIEWS_ENABLED` (`amplify/modules/generic/shared/config.ts:29`) exists for this: its comment says off while behind basic auth, but the value is `true`. Setting it to `false` and deploying `main` should fix those four routes.
- Not verified: the 502 on the live site itself (needs the basic-auth login), and whether other direct URLs (`/stores`) also fail. No code cause found for those.
- Invite-only registration protects accounts, not content: without basic auth every guest page is public and can be indexed.
- Native sign-up: Cognito `signUp` in wizard step 2 already sends `clientMetadata` (Turnstile), so the `pre-signup` trigger can check a code there.
- Google/Discord: the account is created by the OAuth redirect, which carries no `clientMetadata`. The app only gets a say at `claimNativeUsername` (complete-profile). The same buttons on `/login` can also start a new account.
- Admin pages are auto-routed from `src/modules/<slug>/admin/` with an `adminCard`.

## Summary / key decisions
- **Beta access**: basic auth goes away, the site is publicly readable but `noindex` until go-live. Only registration is invite-only (Q1).
- **Codes are personal**: every code works exactly once (Q2).
- **Social sign-in**: buttons on `/signup` appear after a valid code. From `/login` they work as today; on return members are logged in, new people get the invite page and continue without a second redirect (Q3, Q3b).
- **Traceability**: a used code shows the member who joined, linked to their profile; all invite records are deleted when the beta ends (Q4).
- **Ending the beta**: one constant in code for frontend and backend; `false` + deploy opens registration, removes the beta texts and `noindex` (Q5).
- **Without a code**: short beta explanation, links to stores and tips, and an Instagram link for the opening news. No waitlist, nothing stored (Q6).
- **Expiry**: none; a code is valid until it is used, revoked, or the beta ends (Q7).
- **Invite link**: `https://www.cosplayresources.nl/signup?invite=K7MP-4XQR`; opening it fills in and checks the code, so the invited person types nothing (Q8).
- **Defaults (confirmed by the go-ahead to build, 2026-12-27)**: Admins only; optional note, no email addresses; Copy link first, Copy code second; code format `K7MP-4XQR`; the site sends no emails; one code at a time.

## UX agent advice (from source, not checked in a browser; proposals until the user decides)
- Invite link `/signup?invite=CODE` first; a one-field gate on `/signup` as fallback. The gate comes BEFORE the social buttons and the wizard, because the social buttons sit above the wizard. Valid link: skip the gate, show "Invite accepted".
- Keep the code in sessionStorage and strip it from the URL; it survives refresh and the same-tab OAuth trip. Gate bypassed for `?unverified=1`, `?resume=` and a pending verification.
- No code on `/signup`: "We're in beta, so new accounts need an invite. You can browse every store and tip without one." + Browse stores / Browse tips.
- `HomeJoin.vue` card and `/login` get one line plus "I have an invite"; vote/comment prompts stay unchanged.
- Social: ask on complete-profile only after pending links and `findLinkCandidate`, so existing members never see it. Needs an exit ("Not now, keep browsing") that runs `abandonFederatedSignup`; today `CompleteProfileWizard` has no exit and the router sends people back to it.
- Do not refuse social in `pre-signup`: it cannot tell a new person from a member linking a provider.
- Error copy per state: invalid, expired, revoked, already used, lost between check and submit, check failed.
- Admin page: note, code, status in words, expiry, creator; Copy link primary, Copy code secondary; revoke through `ConfirmDialog`; stacked cards on mobile; no bulk or emailing. Route also goes in `src/router/moduleRoutes.ts`.
- Code format: 8 characters `K7MP-4XQR`, no 0 O 1 I L U; ignore case, spaces, dashes; accept a pasted link; rate-limit the check.
- WCAG: paste allowed, one field, visible label, errors tied to the field, status announced, focus moved after accept/error, real heading on the gate.
- Existing friction it touches: `cleanup-unfinished-signups` skips abandoned native sign-ups (`passwordSetAt` is set at `signUp`); raw untranslated server errors in `useSignupFlow.ts:233`; Turnstile token kept after a refusal; `useAccountLinking.ts:86-91` returns `none` on a failed lookup.
- Unverified: whether Cognito runs `pre-signup` before its username-exists check (matters when resuming with a used code).

## Q&A log
### Q1 - What is protected during the beta
- Asked: public site with invite sign-up / public but not indexed / stay private / both.
- Captured: **Public but not indexed.** Anyone with a link can read; search engines stay out until go-live.
- Implications: `noindex` must be easy to drop at go-live, together with the invite requirement. Link previews can stay on (`LINK_PREVIEWS_ENABLED = true`) once basic auth is off; its comment then needs no change. Social crawlers must still be able to fetch pages, so use a noindex header/meta, not a robots.txt block.

### Q2 - Personal or shared codes
- Asked: number of uses per code / personal only / shared only.
- Captured: **Personal codes only.** One code, one account; no "max uses" field.
- Implications: overrides the UX agent's multi-use advice. The agent's "a rare overrun by one is fine" conflicts with single use, so redeeming must be atomic (conditional write). When the code is claimed is still open.

### Q3 - Google/Discord for new people
- Asked: ask code before and after / email sign-up only / ask only on return.
- Captured (user's words): "on /login when they click a discord or google button, they should be forwarded to a page asking them the invite code.. So probably /signup, and then forwarded again to the discord or google thing. Does that make sense?"
- Catch: at the click we cannot tell a new person from an existing member, so members would get the invite page at every login. Follow-up asked in Q3b.

### Q3b - Where the /login social route asks for the code
- Asked: invite page after Google / ask at the click / invite page, then Google again.
- Captured: **Invite page after Google.** Members never see it; new people enter the code once and go on to complete-profile.
- Proposal by Claude (not asked, technical): a code is reserved for the email address at `signUp`, final when the account is confirmed, and released if the sign-up is abandoned (e.g. after 24 hours). Social: claimed in `claimNativeUsername`. Keeps "one code, one account" exact without locking codes for ever.
- Must check when building: a temporary social account is already signed in and may call owner-level mutations such as `Profile.create` directly, so the invite check needs a server-side gate there too, not only on the page.

### Q4 - What admins see of a used code
- Asked: show who joined until beta ends / only 'used on date' / show who joined and keep it.
- Captured: **Show who joined, until beta ends.** Invite records are deleted at the end of the beta.
- Implications: mention it in the privacy text (en + nl); deleting an account should also clear its link on the invite. The end-of-beta delete removes rows only; dropping the table itself needs the user's separate approval (table rule in CLAUDE.md).

### Q5 - What ends the beta
- Asked: one switch in code / switch in the admin area / fixed end date.
- Captured: **One switch in code.** Shared by frontend and backend, covers the invite requirement, beta texts and `noindex`.

### Q6 - Visitor without a code
- Asked: browse plus follow / ask by email / waitlist form / browse only.
- Captured: **Browse, plus follow you** (Instagram link).

### Q7 - Expiry
- Asked: 30 days fixed / choose per code / until the beta ends.
- Captured: **Until the beta ends.** No expiry field and no "expired" state or copy; the UX agent's expiry advice drops out.

### Q8 - Backstop on the defaults
- Asked: are the defaults right, is anything missing?
- Captured: "Is there a link that we can give?" -> yes, the invite link above. The defaults themselves were not explicitly confirmed.

## Design brief (Impeccable `shape`)
- **Job**: an invited cosplayer creates an account without noticing much of the beta; someone without a code learns why and keeps browsing.
- **Outcome**: link opened -> normal sign-up page with a quiet "Invite accepted" line. The gate only shows without a valid code.
- **Direction**: existing craft-workbench look, nothing new: one paper card with a heading, one field, one ink button. No banner, no pop-up, no beta label across the site.
- **States**: checking, accepted, unknown, revoked, already used, lost during sign-up, check failed; admin list empty / unused / used by @name / revoked.
- **Admin page**: list first; create = note + button; the new invite appears on top with Copy link focused. Stacked cards on mobile.
- **Boundaries**: no waitlist, emailing, expiry, multi-use or bulk creation.

## Build plan (go-ahead given 2026-12-27, including the new `InviteCode` table)
1. `BETA` constant shared by frontend and backend; `noindex` robots meta in `index.html` while it is on (not robots.txt, so link previews keep working).
2. Backend: new `InviteCode` model (Admin only), public check that returns only a status, atomic reserve in `pre-signup`, final claim on confirmation and in `claimNativeUsername`, release of abandoned reservations, revoke.
3. Sign-up: invite link handling, gate before social buttons and wizard, no-code message; same gate on complete-profile with a "Not now, keep browsing" exit.
4. One-line beta texts on `/login` and in `HomeJoin.vue`; en + nl.
5. Admin page `src/modules/users/admin/invites.vue`.
6. Privacy text (en + nl), unit tests, mock backend and e2e, `just check`, `just e2e-all`.
7. User: deploy, create first codes, test the invite link, and only then remove basic auth in the Amplify console.
8. After the commit: `rest-sync`.

## Open flags (pending input)
- Instagram address of the site itself: not in the code -> user
- `pre-signup` lives in the auth stack and needs a table from the data stack, which already depends on auth: possible circular dependency -> check first when building
- Whether Cognito runs `pre-signup` before its username-exists check -> check when building
- Do direct URLs other than the four detail routes also fail behind basic auth? -> user
