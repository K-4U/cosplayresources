# SES Email Setup: Brainstorm / Discovery Notes
Date: 2026-07-29 · Goal: Set up AWS SES for transactional email sending in the Amplify Gen 2 backend, using SES-hosted email templates, so Cognito auth emails (and possibly Lambda-triggered notifications) go out via SES instead of Cognito's default sender.

## Context found in codebase before asking questions
- `amplify/auth/resource.ts` already has a **commented-out** `emailConfiguration` block:
  ```ts
  cfnUserPool.emailConfiguration = {
    emailSendingAccount: 'DEVELOPER',
    sourceArn: `arn:aws:ses:eu-central-1:${accountId}:identity/no-reply@cosplayresources.nl`,
    from: 'Koen van CosplayResources.nl <no-reply@cosplayresources.nl>',
  };
  ```
  → Confirms: region `eu-central-1`, intended sender identity `no-reply@cosplayresources.nl`, domain `cosplayresources.nl`.
- `amplify/functions/notify-password-changed/handler.ts` is an explicit **stub**: "TODO: send email notification... pending SES setup and uncommented emailConfiguration wiring in amplify/auth/resource.ts." This is a Lambda triggered via AppSync (not a Cognito trigger) — called by frontend after a successful password change, currently just logs.
- No `@aws-sdk/client-ses` or `@aws-sdk/client-sesv2` dependency installed yet.
- `amplify/custom/cdn.ts` shows a precedent for custom CDK constructs living in `amplify/custom/` for infra pieces (like the CloudFront CDN) outside Amplify's built-in resource definitions — SES domain identity / templates would likely follow a similar pattern (`amplify/custom/ses.ts` or similar), wired into `backend.ts`.
- Repo rule (`.github/instructions/backend.instructions.md`): all Amplify resources must go through `defineModule()` — a raw SES CDK construct would be wired via `postInit` on some module, or as a standalone custom construct like `CustomCdn`.
- No existing SNS bounce/complaint topic, no existing SES verified identity/domain setup found in the codebase.

## Summary / key decisions
- Scope: (1) uncomment/wire the existing Cognito `emailConfiguration` SES block in `amplify/auth/resource.ts`, (2) build out `notify-password-changed` to actually send a real HTML email via SES, AND (3) add a **customMessage** Cognito Lambda trigger so Cognito's own built-in emails (signup verification code, forgot-password code) can also be fully-branded HTML — not just Cognito's default plain-text/simple-HTML string customization.
- Technical clarification (confirmed via Context7 `/aws-amplify/docs`): Amplify Gen 2's `defineAuth({ triggers: { customMessage } })` maps directly to Cognito's `CustomMessage` Lambda trigger. This trigger returns a `emailSubject`/`emailMessage` string (can be full HTML) based on `event.triggerSource` (e.g. `CustomMessage_SignUp`, `CustomMessage_ForgotPassword`, `CustomMessage_ResendCode`) — Cognito then sends that HTML via whatever `emailConfiguration` sourceArn/SES identity is configured. This is technically distinct from actual **SES-hosted templates** (`AWS::SES::Template` / `SendTemplatedEmail` API), which only make sense for Lambda-initiated sends like `notify-password-changed` (Cognito's own emails can't be pointed at an SES-hosted template — the HTML has to be returned inline from the customMessage trigger).
- So the real plan: SES-hosted templates (CfnTemplate + SendTemplatedEmail) for Lambda-sent notifications (password-changed, and possibly future ones); a `customMessage` trigger with inline HTML (probably rendering shared template partials in code, not stored in SES) for Cognito's own auth emails.

## Q&A log
### Q1 — Which emails need SES / custom templates
- Asked: Which emails should go through SES with real templates — just notify-password-changed, or also Cognito's built-in emails (verification/forgot-password codes)?
- Captured: Both. (1) Uncomment the existing SES wiring for Cognito. (2) Build out notify-password-changed for real HTML sends. (3) Also add a customMessage Lambda trigger so Cognito's verification/forgot-password emails become full HTML via SES, not just plain text.
- Flags: none

### Q2 — Current SES account status (verified directly via AWS CLI, account 136492549283, eu-central-1)
- Asked: n/a — checked directly via `aws sesv2 list-email-identities` / `get-account` / `list-email-templates` after user logged into AWS CLI.
- Captured:
  - Domain `cosplayresources.nl` — verified (`VerificationStatus: SUCCESS`), sending enabled.
  - Email address `no-reply@cosplayresources.nl` — verified, sending enabled.
  - **Account is still in SES sandbox**: `ProductionAccessEnabled: false`, `Max24HourSend: 200`, `MaxSendRate: 1/sec`. In sandbox, SES can only send to verified recipient addresses/domains — real users won't receive mail until production access is requested and granted.
  - No SES email templates exist yet (`ListEmailTemplates` → empty).
- Flags: **Requesting SES production access** is an AWS support-case action outside this codebase — user must do this themselves (or ask me to help draft/submit the request) before real end-users can receive these emails. Sandbox is fine for building + testing with verified addresses in the meantime.

### Q3 — SES production access request handling
- Asked: Should I help draft/submit the SES production-access support case now?
- Captured: No — user will handle the production access request separately/later. Build everything now assuming sandbox constraints (works fine for dev/testing with verified addresses); production access is an operational follow-up, not a code blocker.
- Flags: Remind user again at the end that nothing will reach real end-user inboxes until production access is granted.

### Q4 — notify-password-changed email content/lookup mechanism
- Investigated codebase: the `notifyPasswordChanged` AppSync mutation only receives `{context: 'change'|'set'}` plus the AppSync `identity` (`sub`/`username` — Cognito's native username, NOT necessarily the email, since `usernameAttributes=[]` + `aliasAttributes=['email']` in `amplify/auth/resource.ts`). There is no `email` field on the `Profile` model. Precedent in `link-federated-account/handler.ts`: Lambdas needing user details call Cognito Admin API (`AdminGetUserCommand`) via `@aws-sdk/client-cognito-identity-provider`, using `USER_POOL_ID` env var (set via `lambda.addEnvironment` in `postInit`, per `backend.instructions.md`). So `notify-password-changed` will need `AdminGetUserCommand` (by `username` from the identity) to resolve the verified email address before sending.



### Q5 — Brand identity for email templates (found in codebase)
- Investigated: `src/plugins/vuetify.ts` — primary brand color `#B5502F` (Terracotta), secondary `#5C6B3C` (Olive). No logo image asset found in `public/` (only `favicon.svg`/`icons.svg`, no standalone logo lockup usable in an email). App name: "CosplayResources.nl" (per existing `from` display name).
- Flags: No dedicated logo image for email headers — need to confirm text-only vs raster logo approach.

## Open flags (pending input)
- SES production access request → user, to be handled separately after this build.
- Email header branding (logo vs text-only) → pending Q6 answer.

### Q6 — Email header branding
- Asked: Text-only wordmark, provide a logo image, or skip branding?
- Captured: Text-only wordmark header, styled in brand colors (`#B5502F` terracotta / `#5C6B3C` olive). No image asset needed.
- Flags: none

### Q7 — Which emails get HTML treatment
- Asked: signup code / forgot-password code / password-changed alert, and optionally admin-invitation email — which ones?
- Captured: All 4 — signup verification code, forgot-password reset code, password-changed security alert, and the admin-created-account invitation email (userInvitation).
- Flags: none

### Q8 — Email localization
- Asked: English-only, or look up UserSettings.language per-user to localize?
- Captured: English only for now. Avoids extra DynamoDB lookup complexity inside Cognito Lambda triggers. Can revisit localization later as a follow-up.
- Flags: none

### Q9 — SES-template vs inline-HTML architecture
- Asked: given the Cognito customMessage constraint (inline HTML only, no real SES Template reference), keep it simple (shared code-based HTML builder for all 4, real `AWS::SES::Template` only for the Lambda-sent password-changed email) or go bigger (make all 4 fully Lambda-driven so all can use real SES templates)?
- Captured: Keep it simple. Shared HTML-builder function/module in code used to render all 4 email bodies consistently (signup, forgot-password, invitation via `customMessage` trigger; password-changed via Lambda). Only `notify-password-changed` gets an actual `AWS::SES::Template` (CfnTemplate) + `SendTemplatedEmail` call, since it's the only one that's genuinely Lambda-initiated.
- Flags: none

### Q10 — Password-changed email "wasn't you" warning
- Asked: include a "wasn't you?" warning/CTA linking to reset-password or support?
- Captured: Yes — include a warning section: "If you didn't make this change, reset your password immediately / contact support" with a link to /forgot-password (and a support contact, e.g. mailto or a support email address — need exact support contact, see flag).
- Flags: exact support contact address/link not yet confirmed — will default to reusing `no-reply@cosplayresources.nl` reply-to or check if a support email exists elsewhere in the codebase.

### Q11 — Support contact resolution (found in codebase)
- Investigated: `src/modules/users/components/auth/LinkAccountPrompt.vue:119` already uses `mailto:support@cosplayresources.nl` elsewhere in the app.
- Captured: Use `support@cosplayresources.nl` as the support contact in the password-changed "wasn't you?" warning. Flag resolved.

### Q12 — Base URL for email links
- Asked: hardcode https://cosplayresources.nl, or make it an overridable env var / CDK context param?
- Captured: Overridable env var/CDK context param, defaulting to `http://localhost:5173` for sandbox. Lets prod deploys override to the real domain once finalized, without editing code.
- Flags: Need to pick the actual mechanism — Amplify Gen 2 supports CDK context params (`amplify.toml`/`--context`) or plain `process.env` set at synth time. Will use a simple exported constant with an env var override (e.g. `process.env.APP_BASE_URL ?? 'http://localhost:5173'`), consistent with how other Lambda env vars are wired in `postInit` per backend.instructions.md.

### Q13 — Subject lines and core copy
- Asked: proposed subjects/copy for all 4 emails.
- Captured: Approved as proposed:
  1. Signup verification — Subject: "Confirm your CosplayResources.nl account" — Body: "Use this code to verify your email: {code}"
  2. Forgot-password code — Subject: "Reset your CosplayResources.nl password" — Body: "Use this code to reset your password: {code}"
  3. Admin invitation — Subject: "You've been invited to CosplayResources.nl" — Body: "An account was created for you. Username: {username}, temporary password: {code}. Sign in and set a new password."
  4. Password-changed alert — Subject: "Your CosplayResources.nl password was changed" — Body: "Your password was just changed. If this wasn't you, reset your password immediately or contact support." + "wasn't you?" CTA linking to {baseUrl}/forgot-password and mailto:support@cosplayresources.nl.
- Flags: none

### Q14 — DKIM/domain verification detail (verified directly via AWS CLI)
- Investigated: `aws sesv2 get-email-identity --email-identity cosplayresources.nl` — DKIM signing enabled + Status SUCCESS (easy-DKIM, 3 CNAME tokens active), VerifiedForSendingStatus true, existing configuration set "my-first-configuration-set" already attached. Domain infra is fully ready on the AWS side.
- Flags: none — no action needed here.

### Q15 — Where the SES CfnTemplate resource lives
- Asked: colocate in notify-password-changed's postInit, or a dedicated amplify/custom/ses.ts construct?
- Captured: Colocate in `notify-password-changed`'s own `postInit` — matches repo convention of modules doing their own CDK wiring inline (per `backend.instructions.md`), no new file needed.
- Flags: none

## Final summary — implementation plan
1. **Uncomment + finish** the `emailConfiguration` block in `amplify/auth/resource.ts` (SES DEVELOPER sending, sourceArn `no-reply@cosplayresources.nl`, `eu-central-1`) — already has verified domain + DKIM in SES (confirmed live).
2. **Add a `customMessage` Cognito Lambda trigger module** (`amplify/auth/custom-message/{resource,handler}.ts`, wired into `defineAuth({triggers: {customMessage}})`) that returns full branded HTML for: `CustomMessage_SignUp` (verification code), `CustomMessage_ForgotPassword` (reset code), `CustomMessage_AdminCreateUser` (invitation). Keep `verificationEmailStyle: 'CODE'` (current OTP-based UX).
3. **Build a shared HTML email-builder module** (e.g. `amplify/shared/email-template.ts` or similar) — a plain TS function producing consistent branded HTML (text-only wordmark header in `#B5502F` terracotta / `#5C6B3C` olive, footer, CTA button style) — reused by both the customMessage trigger (inline string) and the notify-password-changed Lambda (as the SES template's HTML content at deploy time).
4. **Add a real `AWS::SES::Template`** (CDK `CfnTemplate`) for the password-changed email, created inside `notify-password-changed`'s `postInit`, rendered from the shared HTML builder. `notify-password-changed/handler.ts` calls `SendTemplatedEmailCommand` (`@aws-sdk/client-sesv2` — needs adding as a dependency) after resolving the user's verified email via `AdminGetUserCommand` (`@aws-sdk/client-cognito-identity-provider`, already installed) using `USER_POOL_ID` env var (set via `lambda.addEnvironment`, per existing convention).
5. **Grant IAM**: `notify-password-changed` Lambda needs `ses:SendTemplatedEmail` (scoped to the identity ARN) + `cognito-idp:AdminGetUser` (scoped to the user pool ARN) added in its `postInit`.
6. **Base URL for email links**: `process.env.APP_BASE_URL ?? 'http://localhost:5173'`-style constant, overridable per environment; used for the forgot-password link in the security alert.
7. **English-only** copy for all 4 emails (no localization lookup) using the approved subject lines/copy above.
8. **Password-changed alert** includes a "wasn't you?" warning section linking to `{baseUrl}/forgot-password` and `mailto:support@cosplayresources.nl`.
9. Note to user: **SES account is still in sandbox** (200/day, 1/sec) — real end users won't receive these emails until production access is requested; user will handle that separately.
10. Out of scope for this pass (not raised as blockers, can be follow-ups): SES bounce/complaint SNS notifications, per-user email localization.

## Design & UX Review

### Design Planner — Finalized Decisions
(Answered by user via clarifying questions before the agent was interrupted)

1. **Dark-mode strategy**: Force-light — `<meta name="color-scheme" content="light">` + `<meta name="supported-color-schemes" content="light">` + inline `bgcolor` attributes on all containers. No `@media (prefers-color-scheme: dark)` overrides. No true dark variant.
2. **Outlook desktop support**: Not needed — skip VML bulletproof-button technique. Use simple `<a>` with inline padding/background-color (won't be pill-shaped in Outlook desktop but works everywhere else). No MSO conditionals.
3. **Footer**: Minimal only — "CosplayResources.nl · This is an automated message, please do not reply." No KVK number, no physical address.

### UX & Navigation Specialist — Findings (all 7 approved by user)

**TODO 1 — Code presentation (bare digits)**
Render all 6-digit codes as bare digit strings — no spaces, no dashes, no grouping (e.g. "465146", never "465 146").
Wrap in a `<span>` to prevent iOS auto-linking as a phone number. Consistent with the `verificationCode` sanitizer in `useForgotPasswordFlow.ts` (strips non-digits, truncates to 6).

**TODO 2 — Forgot-password deep link**
Link the reset-code email CTA to `/forgot-password?mode=confirm` (not just `/forgot-password`).
Add `route.query.mode === 'confirm'` handling in `forgot-password.vue`'s `onMounted` to skip the choice screen and mount directly in `confirm` mode, with focus landing on the email field.
Do NOT put the email address in the URL — avoid PII in logs/browser history.

**TODO 3 — Plain-text fallback line**
Add a plain-text fallback line below the OTP display in the forgot-password email:
"If the button above doesn't work, go to: {baseUrl}/forgot-password?mode=confirm and enter your code manually."

**TODO 4 — Admin invitation: login link + expectation-setting copy**
Link the invitation email CTA directly to `/login`.
Add a sentence setting the expectation that Cognito's `FORCE_CHANGE_PASSWORD` state may prompt a new-password step immediately after first login.
Note: whether the app has a working custom UI for the `newPasswordRequired` Amplify challenge is flagged as an open question (out of scope for email copy, but should be verified separately).

**TODO 5 — Admin invitation: keep temp passwords character-exact**
Do not truncate or reformat the temporary password in the invitation email. Render it exactly as Cognito generates it, wrapped in a monospace `<code>` element.

**TODO 6 — Password-changed alert: reorder CTAs**
Lead with "Contact support" as the primary/first action, "Reset your password" as secondary.
Add sentence: "If you're able to sign in, we recommend changing your password now. If you're locked out or unsure, contact support@cosplayresources.nl immediately."
Rationale: an attacker who changed the password may still have an active session; self-service reset doesn't lock them out immediately.

**TODO 7 — No resend-code copy in emails**
Do not include resend-code instructions or cooldown copy in the emails. Resend UX is handled entirely in-app.

### Approved final copy (incorporating UX amendments)

1. **Signup verification**
   - Subject: "Confirm your CosplayResources.nl account"
   - Body: "Use this code to verify your email: {code}" (code wrapped in `<span>`, no formatting)

2. **Forgot-password reset code**
   - Subject: "Reset your CosplayResources.nl password"
   - Body: "Use this code to reset your password: {code}" + CTA button → `{baseUrl}/forgot-password?mode=confirm` + plain-text fallback line

3. **Admin invitation**
   - Subject: "You've been invited to CosplayResources.nl"
   - Body: "An account was created for you. Username: {username}, temporary password: {code} (rendered character-exact in monospace). Sign in and set a new password. Note: you may be prompted to set a new password immediately after your first sign-in." + CTA → `/login`

4. **Password-changed security alert**
   - Subject: "Your CosplayResources.nl password was changed"
   - Body: "Your password was just changed. If you're able to sign in, we recommend changing your password now. If you're locked out or unsure, contact support@cosplayresources.nl immediately. If this wasn't you, reset your password immediately." + primary CTA: "Contact support" → `mailto:support@cosplayresources.nl` + secondary CTA: "Reset password" → `{baseUrl}/forgot-password`

### Updated implementation plan additions
- Amend plan step 2: `customMessage` trigger forgot-password email CTA links to `{baseUrl}/forgot-password?mode=confirm`
- Amend plan step 8: password-changed CTAs reordered (support first, reset second); amended copy as above
- New step 11: **Update `forgot-password.vue`** — read `route.query.mode` in `onMounted`; if `=== 'confirm'`, call `goToConfirm()` instead of focusing the choice heading (deep-link UX from email)
