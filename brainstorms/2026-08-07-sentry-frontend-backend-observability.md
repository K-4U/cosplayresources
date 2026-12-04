> **UPDATE 2026-12-04:** frontend Session Replay and browser profiling were switched OFF (no consent banner; see `2026-12-04-footer-and-cookie-notice.md`). The Replay answers below (Q5) are superseded.
> **PARTLY DONE** 2026-08-07 · commit f0876ce "feat: integrate Sentry for error tracking and telemetry in frontend and backend" (built over b55b4f8 74c2e06)
> **Still open:** (1) backend source-map upload (only `--enable-source-maps` today; the main gap); (2) frontend page-load and navigation traces are sampled at 1.0, not the planned 1%; (3) the GitHub-issue alert rule (>=5 events per hour) lives outside the repo and is unverified.

# Sentry frontend/backend observability: Brainstorm / Discovery Notes
Date: 2026-08-07 · Goal: define full Sentry rollout for frontend + backend error capture, context, privacy, and operations.

## Summary / key decisions
- Send Sentry events from **production/main only**.
- Default user context: user ID, username, role/group only (no email/IP/full payload by default).
- Backend rollout: instrument all Amplify Lambda functions now.
- Frontend rollout: capture both unhandled errors and handled domain/API errors.
- Frontend Session Replay: 1% baseline sessions + 100% on-error sessions.
- Enable performance tracing at very low rate: 1% frontend, 1% backend.
- Upload source maps for both frontend and backend releases.
- Privacy policy: moderate scrubbing (common secrets only), not strict allowlist mode.
- Alert destination: GitHub Issues only.
- Project layout: split Sentry projects into frontend and backend.
- Backend payload policy: include request body and query params (with moderate scrubbing).
- Global field blocklist required: password, token, authorization, cookie, code, secret, refreshToken, idToken, accessToken.
- Release tagging: Git SHA only.
- Frontend breadcrumbs: include both console and network breadcrumbs.
- Backend enrichment: include breadcrumb-level logs (not full log ingestion).
- GitHub issue automation: create issues only after threshold is hit.
- Auto-issue threshold: >=5 occurrences within 1 hour.
- Runtime behavior on telemetry misconfig: fail-open (app keeps running).

## Q&A log
### Q1 — Environment scope
- Asked: Which environments should send events to Sentry?
- Captured: Production/main only.
- Flags: None.

### Q2 — User context depth
- Asked: For user context on error events, which data should we send by default?
- Captured: User ID + username + role/group only.
- Flags: None.

### Q3 — Backend scope
- Asked: Should backend rollout instrument all Amplify Lambda functions now or phase it?
- Captured: All Lambda functions now.
- Flags: None.

### Q4 — Frontend capture scope
- Asked: Capture only unhandled frontend errors or also handled domain/API failures?
- Captured: Both unhandled + handled.
- Flags: None.

### Q5 — Replay sampling policy
- Asked: Which frontend Session Replay sampling policy should production use?
- Captured: After cost clarification, choose 1% baseline + 100% on error.
- Flags: None.

### Q6 — Tracing policy
- Asked: Enable performance tracing and at what sampling level?
- Captured: Enable tracing with very low sample rate (1% frontend, 1% backend).
- Flags: None.

### Q7 — Source maps
- Asked: Upload source maps for frontend/backend or not?
- Captured: Yes, both frontend and backend source maps.
- Flags: None.

### Q8 — Data scrubbing level
- Asked: Should event data be aggressively scrubbed before sending?
- Captured: Moderate scrubbing (common secrets only).
- Flags: None.

### Q9 — Alert destination
- Asked: Where should new Sentry issue alerts go?
- Captured: GitHub Issues only.
- Flags: None.

### Q10 — Sentry project topology
- Asked: Combined Sentry project or split by runtime?
- Captured: Split projects: frontend + backend.
- Flags: None.

### Q11 — Backend request payload capture
- Asked: Include backend request bodies/query params in Sentry events or metadata only?
- Captured: Include request body + query params by default.
- Flags: None.

### Q12 — Global sensitive-field blocklist
- Asked: With payload capture enabled, should specific sensitive fields be globally blocked?
- Captured: Yes. Block password, token, authorization, cookie, code, secret, refreshToken, idToken, accessToken.
- Flags: None.

### Q13 — Release tagging
- Asked: Which release identifiers should be attached to events?
- Captured: Git SHA only.
- Flags: None.

### Q14 — Frontend breadcrumbs
- Asked: What breadcrumb scope should frontend events include?
- Captured: Include both console and network breadcrumbs.
- Flags: None.

### Q15 — Backend log enrichment
- Asked: Should backend send breadcrumb-level logs, exception-only, or full log ingestion?
- Captured: Breadcrumb-level logs.
- Flags: None.

### Q16 — Issue automation policy
- Asked: Should Sentry create GitHub issues for every new issue or only after threshold?
- Captured: Create GitHub issue only after threshold.
- Flags: None.

### Q17 — Issue threshold
- Asked: Choose the threshold for auto-creating GitHub issues.
- Captured: Create issue when count is >=5 occurrences in 1 hour.
- Flags: None.

### Q18 — Failure mode
- Asked: If Sentry config is missing/invalid, should app fail-open or fail-closed?
- Captured: Fail-open.
- Flags: None.

### Q19 — Completeness backstop
- Asked: Any must-have Sentry behavior still uncovered?
- Captured: No, complete for this round.
- Flags: None.

## Open flags (pending input)
- _None currently._
