# Footer and cookie notice: Brainstorm / Discovery Notes
Date: 2026-12-04 · Goal: decide what the site footer contains, whether a cookie notice is needed (and what it looks like), then get design input from the UX agent, Impeccable and Stitch.

## Context found in the repo (before Q1)
- No footer exists. `src/App.vue` has `<v-app-bar>` + `<v-main id="main-content">` and nothing below; auth pages use `meta.hideAppChrome`.
- Fonts are self-hosted (`src/styles/fonts.css`, "so no request goes to Google").
- Sentry is the only third-party script: prod + `main` branch only; `replayIntegration` (1% sessions, 100% on error), `browserProfilingIntegration`, traces, breadcrumbs (dom clicks, console, network). Scrubs secrets, user context is id/username/role only (see `2026-08-07-sentry-frontend-backend-observability.md`).
- No analytics tag found (no GA / Plausible / GTM).
- Audience: international hobbyist cosplayers, EN + NL UI; "Dutch-run community vs wider brand" is undecided (PRODUCT.md).
- Design system: warm handmade craft-workbench, DESIGN.md; light + dark themes; Vuetify 4 + Tailwind 4.
- Social login (Google, Outlook) and Cognito auth exist.

## Summary / key decisions
Superseded by the section DECISIONS SO FAR below (final as of Q9). Devices: phone and desktop equally important.

## Q&A log
### Q1 — Footer jobs and devices
- Asked: what must the footer do; which clients matter most.
- Captured: legal links + community/contribute + language/theme switch (nav links NOT selected). Phone and desktop equal.
- Also found: Amplify auth tokens and the settings cache live in localStorage (functional, no `document.cookie` use in our code); sessionStorage holds a one-shot first-login flag.
- Flags: none

### Q2 — Cookie stance and third parties
- Asked: how to handle Sentry Replay/profiling (no banner + trim vs consent banner vs info-only); plans for analytics/embeds.
- Captured: user did NOT pick an option. Wants proper legal research ("google it. I need this to be 100% correct"). Says they "do run analytics and might add google analytics later" (what runs today? repo shows no analytics tag, only Sentry: verify). Social media embeds can appear in user-written tips (markdown), outside their control. Never ads.
- Action: research NL/EU rules (Telecommunicatiewet 11.7a, ePrivacy 5(3), AP/EDPB guidance, GA, embeds, Sentry Replay) before deciding.
- Flags: what analytics runs today -> user; legal sign-off beyond research -> user/lawyer (I can research, not give legal advice)

### Research 1 — what the law says (verified vs not)
VERIFIED from primary text (wetten.overheid.nl, Telecommunicatiewet art. 11.7a, version valid 2026-01-01, read 2026-12-04):
- (1) Storing or accessing info on a user's device is only allowed if the user got clear and full GDPR-style information (incl. purposes) AND gave consent. (2) also applies when done by other means than the network.
- (3) Exceptions: (a) solely carrying the communication; (b) storage/access strictly necessary to deliver the service the user asked for, OR, provided it has no or little impact on privacy, to obtain info on the quality or effectiveness of the service.
- (4) Collecting/combining/analysing data on use of several services to treat users differently is presumed to be personal-data processing.
- 11.8a names the ACM as the authority for chapter 11 enforcement (cross-border cooperation article); AP enforces GDPR side. Split per business.gov.nl: AP monitors cookie notification (secondary source).
VERIFIED from primary text (EDPB Guidelines 2/2023, adopted version, PDF read locally):
- Art. 5(3) ePD is technology-neutral: not only cookies. Para 44 names local storage; info entered by the user and stored temporarily still counts (para 62); unique identifiers collected via client-side code = "gaining access" (para 63). The guidelines explicitly do NOT cover the exemptions (para 4): those are national.
VERIFIED from installed code:
- `@sentry/replay` writes key `sentryReplaySession` to sessionStorage (index.js:5715); `@sentry/browser` linkedTraces writes a previous-trace key to sessionStorage (browserTracingIntegration default).
VERIFIED from ACM + business.gov.nl (secondary-ish, fetched): consent must be active, accept/refuse equally visible, no pre-ticked boxes, no cookie wall, withdrawal as easy as giving, no consent hidden in T&Cs; functional + low-impact analytical may skip consent but must be disclosed; privacy-sensitive analytics and tracking need consent.
Sentry docs: consent "depends on your risk assessment"; docs do not state the storage mechanism; Replay can be started late (`addIntegration` / `replay.start()`).
NOT VERIFIED (secondary sources only): Digital Omnibus: Council mandate 21 Oct 2026 keeps cookie rules in ePrivacy and adds consent-free uses; Parliament has no position yet; current law applies until it passes. AP page itself returned 403. Nothing authoritative found on Google Analytics under NL law, nor on operator liability for user-posted embeds (SIDN: site owner stays responsible).
MY READING (not a legal ruling): error events + traces fit 11.7a(3)(b) if kept to little privacy impact; Replay (records interaction sessions) and profiling are the grey zone; GA = treat as needing consent; user-posted embeds = needs click-to-load or consent.

### Q3 — Analytics today + architecture
- Asked: what analytics runs today; which cookie architecture (banner-ready/none, banner now, cookieless).
- Captured: "Sentry and Amplify etc. Will add google analytics later." User asks: "Do we not need the full consent banner because of social media embeds?" (no architecture picked yet).
- Finding while answering: `MarkdownRenderer.vue` uses md-editor-v3 MdPreview 6.5.6 with markdown-it `html: true` and default `sanitize` = identity, no CSP found. So tips/comments can contain raw `<iframe>` embeds AND unsanitized HTML (stored-XSS risk, e.g. `<img onerror>`): separate security issue; fix = DOMPurify allowlist, which also gives control over which embeds can exist.
- Answer given: embeds need a gate per embed (click-to-load placeholder), not necessarily a global banner; GA later is what forces a real banner (or cookieless alternative instead).
- Flags: confirm architecture -> user; XSS hardening -> separate task; legal sign-off -> user/lawyer

### Q4 — Click-to-load UX + analytics alternatives
- Asked: architecture (banner-ready / banner now / cookieless).
- Captured: user doubts click-to-load placeholder UX ("doesn't feel like a good UX") and asks what the UX agent thinks. Also asks for GA alternatives: self-hosted, AWS-native, or free (Plausible/Umami mentioned by me). No architecture picked yet.
- Research (secondary sources, vendor-ish): Umami = MIT, free self-host, cookieless; GoatCounter = EUPL, free self-host, free hosted for non-commercial; Plausible CE = AGPL-3, free self-host (needs Postgres + ClickHouse, 2 releases/yr, fewer features); Matomo on-prem = free, not cookieless by default, advanced features paid. AWS native: CloudWatch RUM works with cookies off (page views, web vitals) but cookies on gives user/session id (privacy regs apply), billed per event, data kept 30 days; it is performance monitoring not product analytics. Amazon Pinpoint support ended 2026-10-30. Dutch exemption: AP reportedly accepts fully anonymous analytics used only by operator (via Snoobi/Matomo blogs, not regulator); GA fails on third-party data use; self-hosting alone doesn't create the exemption.
- UX agent verdict (ux-specialist, design opinion, not legal advice): click-to-load per embed is acceptable and arguably better than a banner here (embeds are rare and in-context). Make the first click both consent AND play (one tap); title + poster fetched at save time and self-hosted (never hotlink); "Always load YouTube content" checkbox in localStorage (generally strictly necessary storage, confirm with legal); per-provider toggle in footer "Privacy settings" is mandatory (withdraw as easy as give); always show "Open on YouTube" link; no "load all embeds" button. A11y: real <button> named "Load YouTube video: {title}", focus moves into titled iframe after load, polite live region, stable aspect ratio, no autoplay, reduced motion, 44px targets, 4.5:1 text and 3:1 border/focus ring in both themes, two-tone focus ring on poster. A banner is only needed if analytics/ads arrive; hybrid = one footer preferences dialog for everything while embeds keep inline placeholders.

### Q5 — Architecture response
- Asked: lock in no banner + Umami (self-host) + click-to-load + footer Privacy settings?
- Captured: user OK with the rest but self-hosting adds AWS cost, wants AWS-native analytics instead.
- Research: Amplify Hosting gives free CloudWatch metrics (requests, bytes, 4xx/5xx, latency) and CSV access logs (2 weeks, best-effort), no visitor/page analytics. CloudWatch RUM = AWS-native web analytics (page views, sessions, web vitals, JS errors, custom events); cookies optional (cookies give user/session ids and are subject to privacy rules); billed per event (third-party source: ~$1 per 100K events, one-time 1M free trial: unverified, check AWS pricing page); data stays 30 days; needs a Cognito identity pool role. CloudFront logs+Athena not available since Amplify owns the distribution. Non-AWS zero-ops alternatives: Umami Cloud free tier (1M events/mo), GoatCounter hosted (free non-commercial).
- Note: Sentry already records page-load/TTFB metrics and 100% pageload/navigation traces; RUM would overlap on performance.
- Flags: verify RUM per-event price on AWS pricing page; confirm RUM cookies-off is consent-free in NL (no authoritative source found).

### Q6 — Analytics goals and tool
- Asked: what analytics must answer; which tool.
- Captured: goals = traffic and top pages + performance and errors (NOT outbound store clicks, NOT funnels). Tool = CloudWatch RUM with cookies off.

### Q7 — Operator and community links
- Captured: operator = individual (not a company). Footer links wanted: contact (email or form), social profiles (Instagram / TikTok / Facebook), GitHub issues. No Discord.
- Flags: which social handles and the contact address -> user (placeholders until given).

### Q8 — Legal pages and auth pages
- Captured: footer links to Privacy statement, Terms of use / community rules, Cookies & storage page, About / who runs this. Login/signup pages (hideAppChrome) get a slim legal line only (Privacy + Terms under the form), not the full footer.

### Design input 1 — UX agent on footer + Privacy settings (design opinion, not approved)
- Phone: one column, no accordions; order Community (Contact, Add a store, Write a tip, Report a bug, 3 labelled social icon buttons) then Legal (About, Privacy statement, Terms, Cookies & storage, Privacy settings) then Language/Theme; 44px rows. Desktop 1280: 3 columns (Community, Legal, Preferences), DOM order = visual order (no CSS order). Cut tagline/brand blurb/copyright flourish. Label by intent ("Report a bug" with GitHub icon). Privacy settings marked with an icon since it opens a dialog.
- Language switch belongs in the footer (default from navigator.language). Theme toggle already in app bar: footer copy is duplicate; if kept, one shared component bound to the same setting; otherwise cut the footer copy. Language names in own language with lang attr.
- Privacy settings: dialog on desktop, existing `BottomSheetPanel` on phone, ONE shared content component; Cookies & storage page has a button opening the same thing; trigger `<button aria-haspopup="dialog">`; focus trap, Escape, focus return; switches apply immediately (no Save) with polite live region; explicit Close button; turning a provider off reverts loaded embeds to placeholders; sheet max ~85dvh; placeholders link to the dialog.
- Layout: non-`app` `v-footer`; shell flex column `min-h-dvh`; footer outside `v-fade-transition`; not rendered during loading spinner; bottom padding for phone FAB and editor-action-bar + scroll-padding-bottom (2.4.11); infinite scroll hides footer, so use "Load more" or add "Skip to footer"; add Privacy settings/Privacy/Terms to `useGlobalActions`; `<footer>` outside `<main>`; distinct nav labels ("Legal", "Community"); icon-only socials need names + "opens in new tab"; Contact stays in same relative order on every page (3.2.6).
- Auth pages: same footer component in a slim variant, links open in new tab (3.3.7), list markup; signup states consent in plain sentence ("By creating an account you agree to the Terms and have read the Privacy statement"), never pre-ticked, and NOT used as cookie/embed consent (ACM: no consent hidden in T&Cs); clickwrap sufficiency = lawyer question.
- Risks: footer unreachable/obscured; duplicate controls and confusing "Cookies & storage" vs "Privacy settings" labels; weak dialog focus / withdrawal not reverting embeds / blocked localStorage failing silently; NL strings truncating (test 320px, 400% zoom); contrast and focus ring in both themes over the grain overlay. Cap footer at about 14 links.
- (Tagline conflict resolved in Q9: cut.)

### Design input 2 — Impeccable (full doc: brainstorms/2026-12-04-footer-design-impeccable.md)
- 3 directions: A Colophon (full-width Raised Kraft strip, 2px dashed top seam mirroring the app bar, no card/tape), B Taped label (paper card + washi), C Ledger (2 compact rows). Recommends A (chrome-consistent, scannable on phone, no new tokens). B competes with content cards, C is a link dump on phones.
- Groups: Contribute (Add a store, Write a tip, Bugs & ideas), Find us (Contact info@cosplayresources.nl, Instagram @cosplayresources.nl; no Facebook/TikTok yet), Small print (Privacy statement, Terms & rules, Cookies & storage, About); settings row: EN|NL pill, theme toggle, Privacy settings button; brand block with wordmark + one sentence + ©. Heights ~320px desktop / ~600px phone. Layout follows `app-bar-content` container widths. `AppFooter` outside `router-view`; `AuthLegalLine` for hideAppChrome routes. Risks: phone FAB + editor-action-bar cover footer (pb-20, scroll-padding-bottom); ThemeToggle only 28px tall (needs 44px hit area). Placeholder + Privacy settings designs are in its doc (sections 3+).

### Design input 3 — Stitch (project 3734587001098677722, two screens generated after the first call timed out; Kraft design system assets/f12d3500710544a8a6a53b31eda977ff)
- Desktop: 4 columns (wordmark+tagline, Join in, Follow along, The small print), dashed seam, bottom row with © line, EN|NL pill, moon icon button, underlined "Privacy settings". Close to Impeccable A but the footer has the SAME background as the page (no distinct strip) and wordmark column is mostly empty.
- Mobile: on a slightly darker kraft strip; "Join in" as a 2x2 grid of outlined 44px buttons with icons (nice, scannable); social as 3 round icon buttons with labels but the Facebook label clips at the right edge at 375px; generic icons (camera for Instagram, globe for Facebook); EN|NL pill is terracotta here but olive on desktop (inconsistent); legal links as a loose wrap.
- Stitch INVENTED a bottom tab bar (Home/Tips/Patterns/Profile) that does not exist in the app ("Patterns" is not a module): ignore it. It also invented the line "Run by one cosplay fan in the Netherlands" from my prompt: identity wording needs the user's OK.

### Conflicts to decide
- Tagline/blurb: UX says cut; Impeccable + Stitch keep one sentence.
- Footer theme toggle: UX says cut (app bar has it); Impeccable keeps it with 44px hit area.
- Contribute links: plain list (Impeccable/UX) vs 2x2 button grid on phone (Stitch).
- Brand wording "Run by one cosplay fan in the Netherlands" (identity claim, individual operator).

### Q9 — Final design picks
- Captured: direction A Colophon; cut tagline; theme toggle app bar only; plain 44px contribute links on phones, no "fan" line. (Resolves all four conflicts.)

### Q10 — Contact and socials (user, after design)
- Captured: contact address info@cosplayresources.nl; Instagram handle cosplayresources.nl; NO Facebook, NO TikTok yet. So "Find us" = Contact + Instagram only. User asked for a small starter of the four legal pages: see brainstorms/2026-12-04-legal-pages-draft.md.
- Note: repo `amplify/functions/notify-password-changed/handler.ts:64` uses support@cosplayresources.nl as support address: decide whether it should become info@.

## DECISIONS SO FAR (architecture, locked 2026-12-04 unless noted)
- No sitewide consent banner at launch.
- Sentry: keep error capture + traces; turn OFF Replay and profiling (until consent exists).
- Analytics: CloudWatch RUM, cookies disabled (AWS-native, no GA). Google Analytics dropped (would force a banner).
- User-posted embeds: per-embed click-to-load placeholder (one tap = consent + play, remember per provider, "Open on YouTube" link, self-hosted poster/title) once markdown is sanitized (separate task card proposed: sanitize-user-markdown).
- Footer holds a "Privacy settings" entry for per-provider embed toggles (withdraw consent as easy as give).
- Footer (FINAL, Q9): Direction A "Colophon" (full-width raised-kraft strip, 2px dashed top seam mirroring the app bar, no card/tape; see brainstorms/2026-12-04-footer-design-impeccable.md). Groups: Contribute (Add a store, Write a tip, Report a bug/GitHub issues), Find us (Contact info@cosplayresources.nl, Instagram @cosplayresources.nl; no Facebook/TikTok yet), Small print (Privacy statement, Terms & rules, Cookies & storage, About). Settings row: EN|NL pill + Privacy settings button + (c) 2026 Cosplay Resources. NO tagline/blurb. NO theme toggle in footer (app bar only). Contribute links are plain 44px links (no button grid), no "run by one cosplay fan" line. Operator = individual. Slim legal line (Privacy . Terms, new tab) on auth pages; signup states Terms consent in a plain sentence, never as cookie/embed consent.
- Privacy settings: dialog on desktop, `BottomSheetPanel` on phone, one shared content component, also opened from the Cookies & storage page; per-provider switches apply instantly; turning off reverts loaded embeds to placeholders.
- Shell: footer outside `router-view`/fade transition, non-`app` `v-footer`, flex column `min-h-dvh`, pb-20 on phones + scroll-padding-bottom for FAB/editor bar; "Load more" instead of infinite scroll or a skip-to-footer link; add Privacy settings/Privacy/Terms to `useGlobalActions`.
- Legal check by a privacy lawyer still advised (flags below).

## Open flags (pending input)
- Privacy statement, Terms, Cookies & storage and About page copy not written yet -> user + privacy lawyer for wording (L).
- Verify RUM per-event price on AWS pricing page; confirm cookieless RUM + Sentry error/traces fit art. 11.7a(3)(b) -> lawyer.
- Turn off Sentry Replay + profiling in `src/plugins/sentry.ts` (decision made, not implemented). Replace with CloudWatch RUM (cookies off) -> implementation task.
- Embed placeholder needs sanitized markdown first -> proposed task card "Sanitize user markdown" (not started).
- ThemeToggle only 28px tall in app bar? (Impeccable flag, outside this scope.)
- Stored-XSS / unsanitized markdown HTML in `MarkdownRenderer.vue` (own task, not part of footer work).
- Verify with a privacy lawyer: Sentry error+trace under 11.7a(3)(b); GA consent; embed gating.
