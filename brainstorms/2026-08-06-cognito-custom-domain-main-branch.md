> **DONE** 2026-08-09 · commit 397c773 "Testing to see if this compiles"
> Built over: a6d462a 2e0e3a0

# Cognito custom domain (main branch only): Brainstorm / Discovery Notes
Date: 2026-08-06 · Goal: Define exact plan to use `auth.cosplayresources.nl` as Cognito custom domain for main branch rollout only.

## Summary / key decisions
- Scope constrained to `main` branch rollout path.
- Topic: Cognito user pool custom domain (`auth.cosplayresources.nl`) with AWS prerequisites and repo integration decisions.
- DNS provider is Cloudflare (not Route 53).
- Preference: minimal manual console work; favor code-first setup.
- Selected certificate strategy: one-time manual ACM cert in `us-east-1` with Cloudflare DNS validation; keep Cognito wiring code-first.
- Environment strategy: custom domain only on main/prod user pool; non-main environments keep default Cognito domain.
- Login UX decision: managed login (v2). Goal is clearer CosplayResources branding during social auth (Google/Facebook), with minimal direct usage otherwise.
- Production app origin confirmed: `https://cosplayresources.nl`.
- OAuth callback/logout decision for main: both set to `https://cosplayresources.nl/`.
- Placeholder Amplify domain callback/logout URL will be removed.
- Provider scope for this rollout: Google only; Facebook remains disabled.
- Cloudflare DNS record mode for Cognito custom domain: CNAME with proxy OFF (DNS-only).
- Release constraint: app not live yet, so strict merge-gating for cert/DNS prerequisites is not required.
- Execution preference: do code and manual prerequisites same day, no strict sequence.
- Google OAuth console updates during rollout are user-owned.
- Additional requirement accepted: minimize manual DNS by using a minimal one-off Cloudflare API script (not Terraform, not Lambda).
- One-off Cloudflare automation execution: local run by user with short-lived token.
- One-off DNS script handling: temporary artifact only, not committed.
- Redirect UX pattern: no interstitial; immediate redirect to Google with no extra trust text.
- Non-prod UX: show a small non-production warning badge/text on login surfaces.
- Post-login routing: return to requested page when available, otherwise `/`.
- Redirect failure UX: one clear generic error with Retry action (no categorized taxonomy for now).

## Q&A log
### Q0 — Process alignment
- Asked: Start grilling interview with checkpoint-to-file flow?
- Captured: User indicated no interview question had been asked yet ("Uh, you didn't ask questions?").
- Flags: none

### Q1 — Delivery mode (code-first vs manual)
- Asked: For main branch, should source of truth be Amplify code (`amplify/`) with manual DNS/ACM as external prerequisites only?
- Captured: User prefers minimal console work and clarified DNS is in Cloudflare, not Route 53.
- Flags: none

### Q2 — Certificate strategy prerequisite
- Asked: Manage ACM certificate in `us-east-1` manually (Cloudflare DNS validation), then keep Cognito domain wiring code-first?
- Captured: After clarification, user selected Option A: one-time manual ACM + Cloudflare DNS, then code-first Cognito wiring.
- Flags: none

### Q3 — Environment scoping
- Asked: Use `auth.cosplayresources.nl` only for production/main user pool and keep non-main envs on default Cognito domains?
- Captured: User selected yes.
- Flags: none

### Q4 — Login experience version
- Asked: Managed login (v2) or hosted UI classic (v1)?
- Captured: User chose managed login (v2); noted it should be rarely seen directly, mostly for clear trusted branding during social sign-in flows.
- Flags: none

### Q5 — OAuth callback/sign-out URLs
- Asked: Exact production callback + sign-out URLs for Cognito app client allow-list.
- Captured: Clarified Cognito login host and app callback host are separate concerns; user confirmed production app runs on `https://cosplayresources.nl`.
- Flags: none

### Q6 — Session scope update
- Asked: Continue with grilling and include follow-up specialist review outputs?
- Captured: User requested full flow: check instructions, check skills, use Context7 AWS docs, grill on Cognito custom domain for main only, then run Design Planner agent and UX Specialist and append findings to this brainstorm file.
- Flags: none

### Q7 — Exact callback/logout values
- Asked: For main, keep root URL pattern and use `https://cosplayresources.nl/` for both callback and logout allow-list entries?
- Captured: User selected yes.
- Flags: none

### Q8 — Keep or remove Amplify placeholder domain
- Asked: Keep placeholder Amplify app URL in callback/logout allow-list temporarily, or remove now?
- Captured: User observed the listed `main.d123456789.amplifyapp.com` is a placeholder and asked for upside of keeping it.
- Flags: none

### Q9 — Decision after risk/benefit clarification
- Asked: Keep or remove placeholder after clarifying fallback upside vs attack surface downside?
- Captured: User selected removal now.
- Flags: none

### Q10 — Social provider scope
- Asked: Google-only vs enable Facebook in same rollout?
- Captured: User selected Google-only for now; keep Facebook disabled.
- Flags: none

### Q11 — Cloudflare DNS mode
- Asked: For `auth.cosplayresources.nl`, use Cloudflare CNAME with proxy OFF (DNS-only)?
- Captured: User selected yes.
- Flags: none

### Q12 — Merge gating vs prerequisite timing
- Asked: Block main merge until ACM + DNS prerequisites are complete?
- Captured: User said app is not live yet, so strict gating is not necessary.
- Flags: none

### Q13 — Execution order preference
- Asked: Preferred order between code changes and ACM/DNS prerequisites?
- Captured: User chose same-day execution with no strict order.
- Flags: none

### Q14 — Ownership for Google OAuth console updates
- Asked: Who owns Google Console updates required to match Cognito domain/redirect settings?
- Captured: User will perform these updates.
- Flags: none

### Q15 — Completeness backstop
- Asked: Anything still missing for this rollout scope?
- Captured: User indicated there is one more requirement to add.
- Flags: none

### Q16 — Additional requirement (manual work minimization)
- Asked: What additional requirement should be added?
- Captured: User wants to avoid manual DNS steps and asked whether to add Terraform to control Cloudflare or use a Lambda calling Cloudflare API; concern is potential massive complexity.
- Flags: none

### Q17 — Cloudflare automation approach selection
- Asked: Keep manual DNS, add Terraform, or use minimal one-off API automation?
- Captured: User selected minimal one-off script/API automation (explicitly not Lambda).
- Flags: none

### Q18 — Cloudflare automation execution context
- Asked: Run one-off Cloudflare API script locally vs GitHub Actions?
- Captured: User selected local execution with a short-lived Cloudflare token.
- Flags: none

### Q19 — Artifact retention for one-off script
- Asked: Commit one-off DNS script vs keep temporary only?
- Captured: User selected temporary artifact only, not committed.
- Flags: none

### Q20 — Process correction
- Asked: Why were open decisions listed without immediate questioning?
- Captured: User requested direct questioning to resolve open decisions now.
- Flags: none

### Q21 — Pre-redirect interstitial decision (first pass)
- Asked: Add a confirmation step before redirecting to Google via `auth.cosplayresources.nl`?
- Captured: User asked for clarification on meaning.
- Flags: none

### Q22 — Pre-redirect interstitial decision (clarified)
- Asked: Extra confirmation screen vs immediate redirect with trust text on login page?
- Captured: User selected no interstitial; immediate redirect with trust text.
- Flags: none

### Q23 — Trust-copy tone (first pass)
- Asked: Preferred tone for trust text near Google CTA.
- Captured: User challenged the premise and asked why any text is needed near the Google button.
- Flags: none

### Q24 — Trust-cue necessity challenge
- Asked: Keep minimal trust cue vs none.
- Captured: User said domain-switch warning should be handled by Google consent screen and custom domain solves weird Cognito domain trust; also asked if this adds significant cost.
- Flags: none

### Q25 — Trust-copy final decision after cost check
- Asked: Keep no trust text vs one-liner after confirming no Cognito domain-option cost difference.
- Captured: User selected no extra trust text.
- Flags: none

### Q26 — Non-prod warning treatment
- Asked: Non-prod login UI warning level (none/small/full banner).
- Captured: User selected small non-prod warning badge/text.
- Flags: none

### Q27 — Post-login destination rule
- Asked: Destination after successful login redirect return.
- Captured: User selected: return to originally requested page if present, else `/`.
- Flags: none

### Q28 — Redirect-failure messaging strategy (first pass)
- Asked: Choose simple generic vs categorized failure messages.
- Captured: User requested clarification on why this is needed and what each option means.
- Flags: none

### Q29 — Redirect-failure messaging strategy (clarified)
- Asked: After clarification, choose generic Retry path vs categorized errors.
- Captured: User selected Option A: one clear generic error + Retry.
- Flags: none

## Design Planner findings
- Assumptions:
  - Main/prod uses `auth.cosplayresources.nl`; non-prod may differ.
  - Google-only IdP scope for this rollout.
  - Callback/logout return to `https://cosplayresources.nl/`.
  - Kraft tactile visual language remains source of truth.
- High-priority recommendations:
  - Add bordered trust block near social CTA: explicit redirect to `auth.cosplayresources.nl` and return to `cosplayresources.nl`.
  - Use clear CTA wording with destination context (secure redirect).
  - Add short 2–3 step “what happens next” sequence.
  - Keep support/recovery link adjacent to social CTA.
- A11y guidance:
  - Keep trust-copy before CTA in semantic order for SR users.
  - Preserve linear keyboard order: trust copy -> CTA -> help link.
  - Use strong visible focus cues; avoid color-only state communication.
  - Announce redirect state with polite live region and `aria-busy`.
- Anti-patterns:
  - Hidden/tiny domain disclosures.
  - Vague CTA labels without provider/destination.
  - Showing unsupported providers during rollout.
  - Sudden redirect without explicit context.
- Open questions from design planner:
  - Whether pre-redirect confirmation interstitial is desired.
  - Preferred trust-copy tone (formal security vs friendly).
  - Whether explicit non-prod warning treatment is needed.

## UX Specialist findings
- Assumptions:
  - Findings based on code-surface review + local flow, not direct production inspection.
  - Managed login v2 on `auth.cosplayresources.nl`, return to `https://cosplayresources.nl/`.
- Friction risks:
  - Pre-redirect trust cue currently weak/implicit.
  - Domain jump may feel phishing-like without explicit continuity copy.
  - Spinner-only post-return phases can feel stalled/failing.
  - Placeholder Amplify callback/logout URL in auth config is trust/confusion risk if left.
- Recommended mitigations:
  - Add explicit pre-redirect trust notice with both domains.
  - Hide out-of-scope providers during Google-only rollout.
  - Add step-labeled return states (“Verifying”, “Signing in”, “Returning”).
  - Improve recovery CTAs for redirect/session failures.
  - Preserve intended destination and show signed-in confirmation on return.
- A11y checks:
  - Stable accessible names on social CTAs.
  - Focus placement on meaningful status/heading after return.
  - `aria-current` correct on nav after redirect return.
  - Polite live-region auth status/error announcements.
- Open questions from UX specialist:
  - Confirm Facebook visibility strategy during Google-only rollout.
  - Confirm strict callback/logout allow-list cleanup to `https://cosplayresources.nl/`.
  - Confirm post-login destination rule (home vs deep-link restore).
  - Confirm user-facing taxonomy for redirect failure messages.

## Open flags (pending input)
- None currently.
