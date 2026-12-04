> **DONE** 2026-07-29 · commit 057d479 "feat: implement password reset functionality with email verification and new password setting"
> Marked done by the owner ("probably done"). The page is a choice screen with request/confirm modes rather than the two-column layout in the summary.

# Forgot Password & Change Password Flow: Brainstorm / Discovery Notes
Date: 2026-07-29 · Goal: Design a Vue 3 + Amplify Gen2 (Cognito) forgot-password and change-password flow, accessible (WCAG 2.2 AA) and consistent with codebase conventions.

## Context found in repo
- Auth: AWS Amplify Gen 2, Cognito user pool, via `aws-amplify/auth` (`getCurrentUser`, `fetchUserAttributes`, `signInWithRedirect`, `fetchAuthSession`).
- `src/modules/users/composables/useAuth.ts` — shared auth state (module-level refs), Hub listener for signedIn/signedOut.
- `src/modules/users/composables/useLogin.ts` — login logic.
- `src/modules/users/views/auth/login.vue` — login page (no "forgot password" link currently), signup.vue, complete-profile.vue, logout.vue.
- `custom:passwordSetAt` user attribute exists — tracks when password was last set (used for signup resume logic). Relevant: change-password flow should probably update this.
- No existing resetPassword/confirmResetPassword/updatePassword code found — greenfield.
- File-based routing (`unplugin-vue-router`) — new views go in `src/modules/users/views/auth/`.
- Vuetify 4 components used throughout (`v-text-field`, `v-form`, `v-alert`, `v-btn`, rounded="xl" style).
- i18n via vue-i18n — all user text goes through `t('auth.login.xxx')`-style keys.

## Summary / key decisions

**Forgot password** (`/forgot-password`, public route, `redirectIfAuthenticated: true` like login/signup):
- Two-column layout on one page: Column A "Request a password reset" (email → `resetPassword()`); Column B "I have a confirmation code" (code + reuse `Step3Verify.vue` OTP UI → then reuse `Step4Password.vue` for new password → `confirmResetPassword()`). Both columns usable independently so a user can resume in Column B later without redoing Column A.
- No magic link (Cognito doesn't natively support it; would need a `customMessage` Lambda trigger, out of scope).
- Request-step responses are generic ("if this account exists...") — no account-existence leakage.
- On success: redirect to `/login` with a success message, then send a "your password was changed" notification email (stubbed for now).
- Add an always-visible "Forgot password?" link on `login.vue`, next to/below the password field.

**Change/Set password** (`/preferences/password`, protected route, replaces the "coming soon" tooltip in `LinkedAccountsSection.vue`):
- Adapts based on `hasPassword` (from `custom:passwordSetAt`, same pattern as `LinkedAccountsSection.vue`):
  - Has password → "Change password": current password + new password (`updatePassword()` client-side).
  - No password (social-only account) → "Set password": no current-password field; needs a new backend function (`AdminSetUserPassword`-based) since Amplify's `updatePassword()` requires a valid old password and can't be used for a first-time set.
- No code verification needed (already authenticated).
- Reuses `Step4Password.vue` (strength meter, requirements checklist, HIBP check) for the new-password field(s).
- On success: send the same "your password was changed" notification email (stubbed).

**Shared backend needs:**
- New custom mutations in `amplify/data/resource.ts`, each backed by a function in `amplify/functions/`, invoked via `client.mutations.xxx({...}, {authMode: 'userPool'})` — following the exact `linkFederatedAccount` pattern:
  1. `setInitialPassword` (AdminSetUserPassword) for social-only accounts.
  2. `notifyPasswordChanged` (stub/TODO — logs or no-ops; real SES send is a follow-up task, no SES/email infra exists yet in this repo).

## Q&A log
### Q1 — Scope
- Asked: Design both "forgot password" (unauthenticated) and "change password" (authenticated) flows?
- Captured: Yes, both flows in scope.
- Flags: none

### Context check — delivery channel (self-resolved from code)
- `amplify/auth/resource.ts`: `loginWith.email: true`, no phone/SMS configured, `aliasAttributes: ['email']`. No `emailConfiguration` (SES) active yet (commented out) — default Cognito email sender in use.
- Decision: reset code delivery is via email only (no SMS option to ask about).

### Q2 — Forgot-password flow shape
- Asked: Single wizard page (email → code+password) vs two separate routes?
- Captured: Wizard (single page, two-step), BUT must also support resuming step 2 directly later (e.g. user closed the tab after requesting the code) — so step 2 needs to be reachable on its own without redoing step 1.
- Decision: One route (e.g. `/forgot-password`), internal step state (`'request' | 'confirm'`), but step 2 also reachable via query param (e.g. `?email=...&step=confirm`) or a dedicated resumable state, so a returning user with only the emailed code can jump straight to entering code + new password.
- Flags: none

### Q3 — Resume mechanism / layout
- Asked: Persist email locally to auto-resume step 2? Or magic-link email (if Cognito supports it)?
- Captured: User wants magic link ONLY if natively supported by Cognito; otherwise wants a two-column layout on one page: left column "Request a password reset" (email field), right column "I have a confirmation code" (code field) which leads into the "Set a new password" step. Reuse code-entry UI from signup wizard.
- Research: Cognito's `resetPassword`/`confirmResetPassword` delivers a plain numeric code by default — no native magic-link support. A magic link would require adding a `customMessage` Lambda trigger (not present in `amplify/auth/resource.ts`) to embed the code in a URL, plus a route to parse it. Out of scope / not "native".
- Decision: NO magic link. Build two-column layout: Column A = request reset (email → calls `resetPassword()`), Column B = enter code + new password (calls `confirmResetPassword()`), reachable independently/simultaneously on the same page. Reuse `src/modules/users/components/signup/Step3Verify.vue` (code input + resend) and `Step4Password.vue` (password fields) patterns from the signup wizard.
- Flags: none

### Context check — settings home & password policy (self-resolved from code)
- Existing account settings page: `src/modules/users/views/preferences/index.vue`, with `src/modules/users/components/preferences/LinkedAccountsSection.vue` already there. This is the natural home for a new "Change password" section.
- No custom `passwordPolicy` override found in `amplify/auth/resource.ts` → Amplify Gen 2 default Cognito password policy applies (min length 8, requires lowercase/uppercase/number/symbol). UI must display/validate against this.

### Q4 — Change-password placement & verification
- Asked: Where should change-password live, and does it need a code-verification step?
- Captured: Dedicated route/page (e.g. `/preferences/password`), NOT embedded in the general /preferences page. No verification code needed for change-password since user is already authenticated — just current password + new password (Cognito `updatePassword({oldPassword, newPassword})`). BUT: send a confirmation email after the fact that "your password was changed" — for BOTH flows (forgot-password reset AND authenticated change-password).
- Research: Cognito does NOT natively send a "password was changed" notification email — it only auto-sends the code emails (forgot-password code, verification code). There is no built-in Lambda trigger fired specifically on password change/reset (unlike `postAuthentication`, `postConfirmation`, etc.). To implement the requested "send email after password changed", we need custom logic: a new backend function (SES send, following the existing pattern in `amplify/functions/`) invoked after a successful `updatePassword` or `confirmResetPassword` call from the frontend.
- Decision: Build a small backend function (e.g. `notify-password-changed`) that sends a "your password was changed" email, called after both flows succeed. Needs its own function resource in `amplify/functions/`, following existing patterns (e.g. `log-audit-event`).
- Flags: SES sending is currently NOT configured (`emailConfiguration` commented out in `amplify/auth/resource.ts`) — need to confirm how outbound app email is currently sent (if at all) for other transactional mail, or whether this is the first such use case → owner: user/backend decision.

### Q6 — Social-only accounts (no password set)
- Asked: Should the change-password page support "setting" a first password for Google/Facebook-only accounts (no current-password field), or hide the feature for them entirely?
- Captured: Support both modes on the same page — "Set password" (no current-password field) when `custom:passwordSetAt` is unset, "Change password" (current + new) when it is set. Reuses the `hasPassword` computed pattern already in `LinkedAccountsSection.vue`.
- Research/technical flag: Amplify's `updatePassword({oldPassword, newPassword})` requires a valid old password — it CANNOT be used to set an initial password for a federated-only user who has none. Setting a first password for an already-authenticated federated user needs a backend-assisted approach (e.g. a custom Lambda function using `AdminSetUserPassword`, following the same pattern as `amplify/functions/link-federated-account/`), not a pure client-side Amplify Auth call.
- Decision: "Change password" (has existing password) → client-side `updatePassword()`. "Set password" (no existing password) → new custom backend function (`AdminSetUserPassword`-based), analogous to `link-federated-account`.
- Flags: none (architecture resolved, just needs building)

### Q7 — Post-reset redirect
- Asked: Auto-sign-in after reset, or redirect to login with success message?
- Captured: Redirect to `/login` with a success message (e.g. success alert similar to the existing `?welcome=1` pattern in login.vue), user signs in manually with new password.
- Flags: none

### Q8 — Account-enumeration protection
- Asked: Generic "if this account exists..." messaging, or specific "account not found" errors?
- Captured: Generic message regardless of whether the account exists, to prevent email enumeration. Applies to the "request reset" step's success/error state.
- Flags: none

### Q9 — "Forgot password?" link placement
- Asked: Always visible on login page vs. only after failed login?
- Captured: Always visible, next to/below the password field on `login.vue`, linking to `/forgot-password`.
- Flags: none

### Context check — reusable components confirmed (self-resolved from code)
- `Step4Password.vue`: new-password field + confirm field, live requirements checklist, strength meter, HIBP breach check (k-anonymity API). Fully generic (props: `password`, `confirmPassword`) — reusable as-is for both forgot-password's "set new password" step AND the change/set-password page.
- `Step3Verify.vue`: 6-digit OTP input (`v-otp-input`) + resend-with-cooldown UI. Generic (props: `verificationCode`, `email`, `resendCooldown`, `isResendEnabled`, `resendLoading`) — reusable as-is for forgot-password's code-entry column.
- Resend cooldown logic currently lives in `useSignupFlow.ts` — will extract/adapt equivalent logic for the forgot-password composable.
- Decision: no new password-strength/OTP UI needed — reuse both components directly.

### Q10 — Routing paths
- Asked: /forgot-password + /preferences/password okay?
- Captured: Confirmed, use these exact paths.
- Flags: none

### Context check — backend invocation pattern (self-resolved from code)
- Custom authenticated backend actions are exposed as AppSync custom mutations backed by a Lambda handler: see `amplify/data/resource.ts` (`linkFederatedAccount: a.mutation()...handler(a.handler.function(...))`) and called from the frontend via `client.mutations.linkFederatedAccount({...}, {authMode: 'userPool'})` (`useAccountLinking.ts:98`).
- Decision: the new "set initial password" (AdminSetUserPassword-based) and "notify password changed" (stubbed email) backend actions should follow this exact same pattern — new `a.mutation()` entries in `amplify/data/resource.ts`, each backed by a new function under `amplify/functions/`, invoked via `client.mutations.xxx(..., {authMode: 'userPool'})`.

## Open flags (pending input)
- ~~How should the "password changed" notification email actually be sent~~ RESOLVED: stub it (TODO + function shell that logs/no-ops), full SES setup (domain/sender identity) is a separate follow-up task, not part of this build. -> tracked as follow-up

---

## Design Planner findings (accessibility/UI plan)

All three of the Design Planner's own open questions were confirmed with the user:
- **Initial focus** on `/forgot-password`: autofocus Column A's email field.
- **Toast vs inline duplication**: toast+inline for actionable errors (wrong code, wrong current password); toast-only (no inline alert) for the generic "if this account exists" success state.
- **Rate-limit copy**: reuse existing 60s client-side cooldown pattern + generic friendly message on Cognito `LimitExceededException`.

### 1. Route & Page Layout

**`/forgot-password`** (public, `meta: { redirectIfAuthenticated: true, hideAppChrome: true }`) — mirrors `login.vue`'s shell (`v-container.fill-height`, max-width wrapper, branding block, `v-card.tactile-card`).
- **Desktop/tablet (≥ `md`):** two-column `v-row` (`v-col md="6"` each) with a vertical `v-divider` between columns.
- **Mobile (< `md`):** columns stack vertically (A above B), separated by a horizontal divider with an "OR" label.
- Each column is its own `<section>` with its own `<h2>` (not one shared wizard stepper) — Column A "Request a password reset", Column B "Enter your code".
- Page `<h1>` above both columns (e.g. "Reset your password"). "Back to login" footer link, consistent with login.vue's signup-link pattern.

**`/preferences/password`** (protected, `meta: { requiresAuth: true }`) — follows `preferences/index.vue`'s shell: `AppBreadcrumbs` (`Home → Preferences → Password`), `<h1>`, single-column `SectionCard` (not the settings grid — focused single-purpose page).
- Visible "Cancel"/"Back to preferences" text button as an explicit low-commitment escape hatch.
- Mode-switch (Set vs Change) is signaled via dynamically-changing `SectionCard` title + explanatory sentence under it, derived automatically from account state (no toggle/tab control needed — nothing for the user to switch).

### 2. Component Breakdown

**Reused as-is:** `Step3Verify.vue` (OTP + resend, Column B), `Step4Password.vue` (new-password + confirm + strength/requirements/HIBP, Column B and /preferences/password), `SectionCard.vue`, `AppBreadcrumbs.vue`, `useToastStore`.

**New components:**
| Component | Location | Responsibility |
|---|---|---|
| `RequestResetForm.vue` | `src/modules/users/components/auth/` | Column A: email input, submit, generic success/error. Emits `submitted` with email so Column B can pre-fill. |
| `ConfirmResetForm.vue` | `src/modules/users/components/auth/` | Column B wrapper: composes `Step3Verify.vue` + `Step4Password.vue` + submit, orchestrates "code entered → reveal password fields → submit". |
| `ChangeOrSetPasswordForm.vue` | `src/modules/users/components/preferences/` | `/preferences/password` body: conditional current-password field (Change) vs none (Set), reuses `Step4Password.vue`, mode-aware copy. |

**New composables:**
- `useForgotPasswordFlow.ts` — owns both columns' state, calls `resetPassword()`/`confirmResetPassword()`, generic-message handling, redirect-to-login-with-success. Extracts/adapts the resend-cooldown timer from `useSignupFlow.ts` (recommend lifting into a shared `useResendCooldown()` composable — nice-to-have refactor, not a hard requirement).
- `useChangePassword.ts` — owns `hasPassword` (ideally shared from the same source as `LinkedAccountsSection.vue`/`useAuth.ts`, not re-derived), current/new/confirm state, calls `updatePassword()` or `setInitialPassword` mutation, triggers `notifyPasswordChanged` on success.

**New routes:** `src/modules/users/views/auth/forgot-password.vue`, `src/modules/users/views/preferences/password.vue`.

**`login.vue` change:** add "Forgot password?" `router-link` to `/forgot-password`, directly below the password field (within `v-form`, before submit), right-aligned, matching existing signup-link styling, reachable by Tab.

### 3. Step / State Machines

**Column A (Request reset):** `idle → submitting → requested` (generic success, form cleared/disabled). Per Q8, "user not found" must look identical to `requested` — only genuine network/unexpected errors show an inline error.

**Column B (Confirm code + new password):**
```
entering-code (Step3Verify) → code complete (6 digits) → auto-reveal password fields (Step4Password), do NOT auto-submit
→ user fills new password + confirm → submit enabled once valid
→ submitting → success → redirect to /login?reset=1
             ↘ error (invalid/expired code) → focus returns to code input, code cleared, password field values KEPT (don't punish correctly-typed password)
```
Password fields are conditionally rendered (not just hidden) once code entry completes. Resend available any time during `entering-code`.

**`/preferences/password`:**
```
loading (fetching hasPassword) → ready: mode = 'change' | 'set' (derived, not user-chosen)
  'change': current + new + confirm → updatePassword() (client-side)
  'set': new + confirm only → client.mutations.setInitialPassword(...) (backend)
→ on success (either mode): fire-and-forget client.mutations.notifyPasswordChanged(...) — failure must NOT block/alter user-facing success
→ success: toast + redirect to /preferences
↘ error ('change' mode, wrong current password): inline error under current-password field, focus returns there
```

### 4. Focus Management Plan
| Transition | Focus target |
|---|---|
| `/forgot-password` mounts | Column A email field (confirmed default) |
| Column A submit → `requested` | Success message container (`tabindex="-1"` + `.focus()`) |
| Column B: code completes → password fields reveal | First revealed field (`Step4Password.vue`'s own `fieldRef` autofocus on mount) |
| Column B: invalid code error | OTP input (first cell) |
| Column B: success | Full nav to `/login` — its existing `identifierField` autofocus covers this |
| `/preferences/password` mounts | Page `<h1>` (`tabindex="-1"` + `.focus()`) — deliberate-navigation page, not a CTA funnel, so don't autofocus a form field |
| `/preferences/password` error | Current-password field |
| `/preferences/password` success | Toast fires; focus moves to `/preferences`'s `<h1>` after redirect |

### 5. ARIA Live-Region Strategy
- Column A success: dedicated `div[aria-live="polite"]` wrapping the message (belt-and-suspenders with focus-move) — "If an account exists for that email, we've sent a reset code." Per confirmed defaults: **toast-only**, no inline alert box, for this specific generic success state.
- Column B resend: toast ("A new code has been sent"), confirm toast store already uses `role="status"`/`aria-live="polite"` internally (flag to dev to verify, not a new build item).
- Column B invalid/expired code: inline error via `aria-describedby` on OTP input, wrapped in `div[aria-live="assertive"]` + toast (confirmed default: actionable errors get both toast+inline).
- Submit-in-progress: `v-btn :loading` already conveys busy state — no extra live region.
- `/preferences/password` wrong current password: `aria-live="assertive"` inline alert + `aria-describedby` + toast.
- `/preferences/password` success: toast only (existing store's own live region) + redirect.
- `Step4Password.vue` requirements/strength: NO live-region — already visual/synchronous, avoid keystroke-level announcement chatter.
- Rule: one designated `aria-live` container per column/section, reused for all its status changes — no per-message live regions.

### 6. Keyboard Interaction Notes
- Tab order on `/forgot-password`: Column A fields → Column A submit → Column B OTP cells → resend → (conditional) new-password → confirm-password → Column B submit → "back to login" link. DOM order must match this regardless of visual divider placement.
- `v-otp-input` (`Step3Verify.vue`) already supports arrow/digit navigation + auto-advance — no new logic; only one autofocus target per page (Column A), don't also autofocus Column B's OTP cell.
- No modal/focus-trap needed on either page (no dialogs) — explicitly confirmed N/A, not overlooked.
- Enter key submits both forms (native `v-form @submit.prevent`, matching `login.vue`) — ensure `Step4Password.vue`'s fields sit inside a `v-form` in the new parent components.
- Resend button stays focusable-but-`:disabled` during cooldown with countdown text as its label (reuse `Step3Verify.vue` behavior verbatim).

### 7. Responsive / Mobile Behavior
- `/forgot-password`: two-column desktop → stacked mobile with "OR" divider (§1). Reuse existing spacing scale (`v-card-text pa-6`, field `mb-*`) — no new scale.
- `/preferences/password`: single column at all breakpoints; `SectionCard` already handles responsive padding.
- Both must reflow cleanly at 400% zoom (WCAG 2.2 AA 1.4.10) — use `v-col` breakpoints, not fixed-px widths (only a `max-width` cap like login.vue's `max-width: 480px` is acceptable, never a fixed px column width).

### 8. Error, Empty, and Loading States
| State | Where | Treatment |
|---|---|---|
| Empty email, submit attempted | Column A | Vuetify field validation, no premature red state |
| Generic "check your email" | Column A | Success-styled, toast-only (confirmed default) |
| Invalid/expired code | Column B | Inline error + toast (confirmed default: actionable error) |
| Weak password / mismatch | Column B & /preferences/password | Fully handled by `Step4Password.vue` already — reuse verbatim |
| Wrong current password | /preferences/password | Inline error under field + toast |
| `setInitialPassword` failure | Must block success (password genuinely wasn't set) |
| `notifyPasswordChanged` failure | Must be silently swallowed (client-side log only) — never make a successful password change look failed |
| Page-level loading (`hasPassword` fetch) | Reuse `LinkedAccountsSection.vue`'s exact loading block pattern (`v-progress-circular` + `aria-live="polite"` label) |
| Submit loading | `v-btn :loading` + `:disabled`, matching every existing form |

### 9. i18n Key Naming Scheme (proposal)
```
auth.forgotPassword.title / subtitle
auth.forgotPassword.columnA.title / emailLabel / submit / successMessage / errorGeneric
auth.forgotPassword.columnB.title / subtitle / codeInvalid / submit
auth.forgotPassword.orDivider
auth.forgotPassword.backToLogin
auth.login.forgotPasswordLink
auth.login.resetSuccessAlert   (shown after ?reset=1 redirect)

preferences.password.breadcrumb
preferences.password.titleChange / titleSet
preferences.password.descriptionChange / descriptionSet
preferences.password.currentPasswordLabel
preferences.password.submitChange / submitSet
preferences.password.errorWrongCurrent / errorGeneric
preferences.password.successMessage
preferences.password.cancel
```
`Step3Verify.vue`/`Step4Password.vue` keep using their existing `auth.signup.*` keys as-is — no forked duplicate keys for reused generic components.

### 10. Stateful Behavior & Composables (recap)
- Both composables follow the existing `loading`/`error` ref + call-site `toast` pattern (`useSignupFlow.ts`/`useLogin.ts`).
- `hasPassword` should ideally be a single shared computed (exported from `useAuth.ts`) consumed by both `LinkedAccountsSection.vue` and `useChangePassword.ts`, not re-derived twice.
- No focus-trap/toggle composable needed (no modals/disclosures here).

### 11. Backend Contract Recap
- `client.mutations.setInitialPassword({ newPassword }, { authMode: 'userPool' })` → `{ success, error? }`; on success, the page must locally flip `hasPassword` (or refetch `fetchUserAttributes()`) so it immediately re-renders in "Change" mode if the user stays.
- `client.mutations.notifyPasswordChanged({...}, { authMode: 'userPool' })` → fire-and-forget, failure never surfaces to the user.
- Both follow the `linkFederatedAccount` mutation pattern exactly — no new invocation convention.
