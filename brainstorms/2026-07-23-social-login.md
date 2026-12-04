> **PARTLY DONE** · Google: 2026-07-27 commit 6561c22 "feat: implement social login functionality and enhance user experience with linked accounts management" (linking: 965f7c1 and e73b836 on 2026-07-28, auto-linking 5a120f6 on 2026-09-09)
> Discord: 2026-11-19 commit 7d86eef "feat: add Discord auth provider and provider-based account linking verification" (built although this note deferred it)
> **Still TBD:** Outlook / Microsoft Entra (not built).

# Social Login (Google / Outlook / Discord): Brainstorm / Discovery Notes
Date: 2026-07-23 · Goal: Define exact UX flow, account-linking behavior, and site-wide feature implications for adding Google/Outlook/Discord sign-in, before any implementation begins.

## Summary / key decisions
- **Providers now**: Google + Outlook (via Microsoft Entra ID generic OIDC). Discord deferred (not spec-compliant OIDC, needs custom shim — revisit later).
- **Placement**: Both login and signup pages. Outlined, logo+text buttons, stacked vertically, above an "or" divider, above the email/password fields. Exact colors/dark-mode per `design.instructions.md`.
- **New social signup flow**: Full-page redirect (`signInWithRedirect`) → Cognito auto-creates federated identity → mini post-auth wizard collects **username (pre-filled/suggested from provider name, editable, still uniqueness-validated), nickname, pronouns (all mandatory), optional avatar (pre-filled from provider photo, replaceable)**. No password/OTP steps for social signups.
- **Account linking**: If a verified provider email matches an existing password account, sign into that same account (no duplicate). Requires a custom `preSignUp` Lambda trigger + `AdminLinkProviderForUser` — not built into Cognito, must be implemented.
- **Linked-accounts management**: Preferences/Profile gets a new "Linked accounts" section to connect/disconnect Google/Outlook/password, with a safeguard against removing the last remaining sign-in method.
- **Secrets/infra**: User will register the Google Cloud OAuth app and Microsoft Entra ID app registration himself later, and provide client ID/secret via Amplify secrets (`secret('GOOGLE_CLIENT_ID')` pattern already scaffolded, commented out, in `amplify/auth/resource.ts`). Implementation can proceed without live credentials.
- **No other site-wide features** requested beyond linked-account management.

## Context gathered before interview
- `amplify/auth/resource.ts` already has **commented-out scaffolding** for Google (and Facebook) under `externalProviders`, using `secret('GOOGLE_CLIENT_ID')` / `secret('GOOGLE_CLIENT_SECRET')`. `logoutUrls`/`callbackUrls` already point at `http://localhost:5173/` and a placeholder Amplify prod domain.
- Amplify Gen 2 `externalProviders` natively supports: `google`, `facebook`, `amazon`, `apple`, plus generic `oidc: [...]` and `saml: [...]` entries.
- **Outlook/Microsoft** = not a native provider key; must be configured as a generic `oidc` provider pointing at Microsoft Entra ID (Azure AD), with `clientId`/`clientSecret` secrets + `issuerUrl`. Confirmed via AWS Amplify docs (Context7).
- **Discord** = not a native provider either. Discord's OAuth is *not* a spec-compliant OIDC provider (no standard discovery document), so wiring it into Cognito as a generic `oidc` provider is unofficial/unsupported and may require a proxy (e.g. a Lambda-fronted OIDC shim) to work reliably. This is a real technical risk, flagged below.
- Cognito user pool is currently configured with `usernameAttributes = []` and `aliasAttributes = ['email']` (custom CDK escape hatch) — i.e., email is a secondary alias, not the primary Cognito username. This matters for how federated (social) identities get merged/linked to existing accounts.
- Frontend uses `aws-amplify/auth`'s `signInWithRedirect({ provider: 'Google' })` or `signInWithRedirect({ provider: { custom: 'MicrosoftEntraID' } })` pattern for OIDC.
- Existing signup wizard (`signup.vue`/`useSignupFlow.ts`) is now 5 steps: username+email → password → OTP → identity/pronouns → avatar. Mandatory fields: username, email, password, nickname, pronouns. Avatar optional.

## Q&A log

### Q1 — Provider priority
- Asked: Given Discord's OAuth isn't standards-compliant OIDC (extra backend complexity), how to prioritize Google/Outlook/Discord?
- Captured: **Google + Outlook now.** Discord deferred until Google/Outlook are proven in production; will revisit Discord integration approach later (likely needs a custom OIDC shim or alternate strategy).

### Q2 — Button placement
- Asked: Where should the Google/Outlook buttons appear — login only, signup only, or both?
- Captured: **Both** login and signup pages, same providers, placed at the top of each page/wizard.

### Q3 — Post-social-signup mandatory info
- Asked: New Google/Outlook signups skip password/OTP — but username, nickname, pronouns are still mandatory. How to collect?
- Captured: **Mini post-auth wizard** — skip password + OTP steps entirely, but still collect **username, nickname, pronouns** (mandatory) + **optional avatar**, pre-filled from the provider's profile photo when available (user can replace/skip).

### Q4 — Account linking on matching email
- Asked: What happens if a Google/Outlook sign-in email matches an existing password-based account?
- Captured: **Auto-link by verified email.** If the provider confirms the email is verified and it matches an existing user, sign into that same account — do not create a duplicate.
- Flags: Cognito does NOT do this automatically for federated sign-in — requires a custom `preSignUp` (or similar) Lambda trigger using `AdminLinkProviderForUser` to link the federated identity to the existing native user pool user, keyed on verified email match. This is a real implementation task, not just config. -> backend/Amplify implementation

### Q5 — Managing linked providers
- Asked: Should Preferences/Profile let users see and manage (connect/disconnect) linked providers?
- Captured: **Yes.** Preferences/Profile page gets a "Linked accounts" section showing Google/Outlook (and password, if set) with connect/disconnect actions.
- Flags: Need to decide disconnect safeguards (e.g. don't allow disconnecting the last remaining sign-in method) -> design/UX detail, revisit during implementation planning.

### Q6 — Button visual layout
- Asked: Visual layout for social buttons on login/signup pages?
- Captured: **Outlined buttons** with provider logo + "Continue with Google" / "Continue with Outlook" text, **stacked vertically**, placed **above** an "or" divider, which sits above the email/password fields.
- Flags: Exact styling (colors, border, spacing, dark-mode variants) must follow `design.instructions.md` kraft theme — to be finalized during implementation, not decided here.

### Q7 — OAuth app registration ownership
- Asked: Google Cloud OAuth app + Microsoft Entra ID app registration must happen outside the codebase, in each provider's console. Who does this and when?
- Captured: **User will set these up himself later** and provide client ID/secret as Amplify secrets (`npx ampx sandbox secret set ...`) when ready. Code should be written to consume secrets via `secret('GOOGLE_CLIENT_ID')` etc., same pattern already scaffolded (commented out) in `amplify/auth/resource.ts`. Implementation can proceed without live credentials; social buttons simply won't function until secrets + redirect URIs are configured and `npx ampx sandbox` is deployed by the user.

### Q8 — Username selection for social signups
- Asked: How should username selection work in the mini post-social-signup wizard?
- Captured: **Pre-fill a suggested username** derived from the provider's display name (sanitized: lowercased, spaces stripped, invalid chars removed; deduped with a numeric suffix if taken), but the field stays editable and still runs the existing async uniqueness validation before continuing.

### Q9 — Redirect flow style
- Asked: Full-page redirect vs. popup for the Google/Outlook auth flow?
- Captured: **Full-page redirect** using standard Amplify `signInWithRedirect`. Browser navigates away and back; avoids popup-blocker issues.

### Q10 — Additional site-wide features
- Asked: Any other site-wide features beyond linked-accounts management (avatar re-sync, provider badges, etc.)?
- Captured: **No.** Requirements are considered fully captured.

## Open flags (pending input)
- Discord integration approach (custom OIDC proxy vs. alternative) -> revisit after Google/Outlook ship
- Cognito account-linking via `preSignUp` trigger + `AdminLinkProviderForUser` needs to be built (not built-in) -> implementation task
- Disconnect safeguard: prevent removing the only remaining sign-in method -> UX detail for implementation phase
- Exact button styling (colors/dark-mode) per design.instructions.md kraft theme -> implementation phase
- User must register Google Cloud OAuth app + Microsoft Entra ID app registration and supply secrets before feature is live -> user, post-implementation
