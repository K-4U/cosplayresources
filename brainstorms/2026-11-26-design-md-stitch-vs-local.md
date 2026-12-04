> **DONE** 2026-11-30 · commit pending (done in the worktree `claude/design-md-update-70699c`, not committed yet; add the hash here once it is)
> Not merged as a Stitch delta: `DESIGN.md` was rewritten from the shipped code instead (white 12px cards with a paper shadow, washi tape and wire, deeper-clay accents, an ink-filled main button). Stitch was left out of it.

# DESIGN.md: Stitch latest vs local: Brainstorm / Discovery Notes
Date: 2026-11-26 · Goal: decide which changes from Stitch's newest design direction (V1.2) to merge into the repo's `DESIGN.md`.

## Sources compared
- **Local**: `/DESIGN.md` (untracked, "CosplayResources Kraft", written 20 Nov). Flat, 2px cards, no shadows, Fraunces + Work Sans, full rules (motion, voice, do's/don'ts, a11y).
- **Stitch V1.2** (document screen "DESIGN.md (V1.2 - Logo & Washi Tape Standaard)", version 1.2.0, Dutch). A *delta* doc, not a full replacement. Matches the screen the user linked (node `eb14440779ad4ff994d7717d5b245192`, "Winkels Overzicht - CosplayResources").
- Stitch "Definitief" (version 1.0.0, older despite the name): post-it highlight + shadows, still 2px cards.
- Stitch project design system "Craft Workbench" (Stitch-native `designMd`, 12 KB): re-expression of local in Material-style tokens; Noto Serif (Stitch font enum has no Fraunces); still zero-shadow, 2px.

## Delta: local -> V1.2
| # | Change | Local | V1.2 |
|---|---|---|---|
| 1 | Card radius | 2px (`rounded.sharp`), "sharp cards, pill controls" | new `rounded.card: 12px` |
| 2 | Shadows | none anywhere | `paper-subtle`, `paper-lifted` |
| 3 | Card surface | `#FBF7F0` | `#FCFAF7` (cooler); generated screen actually uses pure `#fff` |
| 4 | Post-it highlight surface | n/a | `#FEF9E7` + border `#E2D3A8` (dark `#353026` / `#4E4738`), 1.5px border, lifted shadow; reserved for "Tip van de Week" / safety memos |
| 5 | Washi tape | n/a | decorative tape over card top edge, no text, -3..3deg, terracotta `rgba(217,120,87,.55)` + olive `rgba(146,166,108,.45)`, semi-transparent |
| 6 | Logo | n/a | typographic wordmark only, never scissors/tool clip-art |
| 7 | Card footer | n/a | 1px top border, upvotes + "comments" counter (no reviews/star ratings) + "Bekijk ->" link |
| 8 | Page header | n/a | Fraunces headline-lg, Work Sans muted subtitle max 650px, one right-aligned CTA |
| 9 | Filters | n/a | collapsible quick filters, pill buttons, tag tree with checkboxes |
| 10 | Language | English | Dutch prose |
| 11 | Dropped | motion, reduced-motion, voice/content, do's & don'ts, focus ring, dark-mode rules, nav rules, stitch divider, subtle seam, grain | (V1.2 simply omits them; not a decision to remove) |

## Drift between the Stitch *screen* and its own V1.2 spec (Winkels node)
- Cards `bg-white`, not `#FCFAF7`; header bg `#F9F5EC`, primary `#BF5538` (spec `#B5502F`).
- Washi tape uses `backdrop-blur` (conflicts with local "no blur/translucency"); one strip is teal `#1AA9B4` (off-palette).
- Header seam is 2px *dotted*; spec says dashed stitch divider.
- Dark navy mock thumbnail (`#0A1A28`) on EVA Foam EU card, emoji icons, filter buttons `rounded-lg` not pill.
- Meta chips (delivery, region) wrap badly at 4-col width.
- Logo mark is an empty placeholder circle.

## Summary / key decisions
- Cards: ADOPT Stitch `rounded.card: 12px` + paper shadows (reverses local "sharp cards, no shadows" core rule).
- From Stitch "Craft Workbench": merge tertiary role (ochre) and input/checkbox/radio specs only.
- Page header + filter patterns: ADOPT both as component rules (controls stay pill-shaped).
- Logo rule: SKIPPED, not part of the design system.
- Result card footer: ADOPT (upvotes, comments count, link; no stars on cards).
- Memo/tip callouts: white card + terracotta accent (no yellow).
- Tape colors: terracotta / olive / kraft tan only, stable per-card hash.
- Washi tape: ADOPT, broad. Featured cosplayer card, author info card (corner tape), and every card in results grids ("adds a playful look that I like"). Overrides earlier "selective".
- Post-it highlight surface: DROPPED (user reversed an earlier yes; "should no longer be a thing").
- Card surface (light): pure white `#FFFFFF` as in the Winkels screen (see Q5).
- Shadows allowed anywhere. Translucency allowed on decorative bits only (tape). Still banned: backdrop-blur, glass panels, gradient blobs (Q10).

## Q&A log
### Q1 — Card shape and depth
- Asked: keep 2px/no-shadow, adopt 12px + paper shadow, or hybrid 12px flat?
- Captured: user chose **adopt Stitch 12px + shadow** (not the recommended "keep sharp + flat").
- Implications to resolve: sharp-card vs pill polarity is gone; "No box shadows anywhere", `v-card elevation: 0` and the Do/Don't lines need rewriting; need to decide where shadows apply (cards only? dialogs, nav, menus?) and whether blur/translucency/gradient bans stay.
- Flags: none

### Q2 — Shadow scope and the blur/glass/gradient bans
- Asked: shadows on cards only (bans stay) / cards + overlays / anywhere with relaxed bans?
- Captured: user chose **shadows anywhere, relax bans** (not the recommended "cards only, bans stay").
- Implications: DESIGN.md "Elevation & Depth" section must be rewritten; the "Replaced an earlier glassmorphism system... never bring back blur" line needs softening. Exactly which bans are relaxed (blur? translucency? gradients?) was not specified; user's answer is blanket. (Superseded by Q10: only translucency on decorative bits is allowed; backdrop-blur, glass panels and gradient blobs stay banned.)
- Flags: resolved in Q10.

### Q3 — Washi tape usage
- Asked: selective (highlights only) / every card in grids / drop it?
- Captured: user chose **selective: highlights only** (recommended) at the time. SUPERSEDED by Q6 (tape on every grid card).
- Implication: the Winkels screen (tape on all 4 cards) deviates from this decision; its tape should go on regular store cards.
- **REVISED in Q6**: user now wants tape on (almost) every card in results grids, plus featured cosplayer and author information. See Q6.
- Flags: none

### Q4 — Post-it highlight surface
- Asked: adopt `#FEF9E7` post-it surface for highlights only / reuse existing tint / none?
- Captured: user first chose **yes, highlights only** (recommended), then REVERSED it while answering Q5: "I want to drop the post-it thing. Because that should no longer be a thing."
- **Final: post-it surface is DROPPED.** No `surface-highlight-postit` tokens, no yellow memo card, no `card-highlight-postit` component, no `paper-lifted` shadow needed for it.
- Implication: washi tape (Q3) now has no post-it pairing; "highlights only" must be defined via featured cards instead. Local DESIGN.md never had post-it, so nothing to remove locally.
- Flags: none

### Q5 — Card surface color
- Asked: `#FCFAF7` (Stitch spec) / keep `#FBF7F0` / pure white (screen)?
- Captured: user chose **pure white as in the screen** ("Let's use pure white as in the screen"), not the recommended `#FCFAF7`.
- Implication: light `surface-raised` / `colors.surface` becomes `#FFFFFF`; dark `#2B2723` unchanged (dark counterpart to confirm); chip and button fills that used `surface` become white too. Contradicts V1.2 spec text, which will need editing.
- Flags: resolved in Q14 (dark card stays `#2B2723`).

### Q6 — Which cards get washi tape
- Asked: featured only / featured + tip of the week / drop tape?
- Captured: user chose none of the options. Said: "Featured cosplayer, and author information as in [Stitch node a4db4145a8654c01b4c927fecde64282, the 'Tip Detail' screen]. Realistically I am thinking of doing it to everything in the results grid, actually. It adds a playful look that I like."
- **Net decision:** tape on featured cosplayer card, the author-information block (as on Tip Detail), AND every card in results grids. This overrides Q3's "selective". Playfulness is the stated reason.
- Implications: tape becomes a default card decoration, not an exception; needs a reusable component (e.g. `WashiTape`) with palette-limited color variants, deterministic per-card rotation/color (stable across renders), decorative `aria-hidden`, no layout shift. Teal tape in the Winkels screen is off-palette.
- Seen on the referenced Stitch node (a4db4145, "Tip Detail - Voorstel Tags & Lay-out (Kopie)"): flat terracotta strip over the top-left edge of the main article card, and a 45-degree *corner* tape over the top-right corner of the author card (Kira Cosplay: avatar, role, pronouns, "14 gidsen geplaatst" chip, bio, "Bekijk alle tips van Kira ->" link). So "author information" = the author side card, with corner tape.
- Note: that same screen contains a yellow post-it style "Markdown Tip & Onderhoud" memo callout and 5-star ratings; with post-it dropped (Q4) the memo callout needs a different treatment -> flag.
- Flags: tape color palette resolved in Q7; memo callout resolved in Q8; pages/contexts where tape must NOT appear (admin lists, dialogs, dense tables, mobile) still open (see Open flags).

### Q7 — Tape colors
- Asked: palette only / palette + pastels / any color?
- Captured: user chose **palette only** (recommended): terracotta, olive, neutral kraft tan; pick per card via stable hash (no flicker); no teal.
- Flags: none

### Q8 — Memo callout styling (post-it dropped)
- Asked: neutral white + terracotta accent / ochre tint / keep yellow one-off?
- Captured: user chose **neutral white card + terracotta accent** (recommended): white surface, 1px border, pin icon, terracotta left/top accent; no yellow token. Resolves the Q6 memo-callout flag.
- Flags: none

### Q9 — Standard card footer
- Asked: adopt V1.2 footer with comments (no stars) / allow stars too / don't standardize?
- Captured: user chose **adopt, comments not stars** (recommended). Footer on result cards: 1px top border, upvotes, comment count, "Bekijk ->" link. Star ratings remain a tip-detail-page matter only.
- Flags: none

### Q10 — What exactly is un-banned (resolves Q2 flag)
- Asked: translucency on decorative bits only / + backdrop-blur / everything?
- Captured: user chose **only translucency on decorative bits** (recommended). Allowed: shadows, semi-transparent washi tape. Still banned: backdrop-blur on surfaces, glassmorphism panels, gradient blobs. The Winkels screen's `backdrop-blur` on tape is therefore NOT allowed.
- Flags: none

### Q11 — Logo rule
- Asked: add wordmark-only rule / wordmark + small icon / skip?
- Captured: user chose **skip: logo isn't part of the design system** (not the recommended option). No logo section in DESIGN.md.
- Flags: none

### Q12 — Page header and filter patterns
- Asked: header rule only / both / neither?
- Captured: user chose **both header and filters** (not the recommended header-only). Document: page header (Fraunces title, Work Sans muted subtitle max 650px, one right-aligned CTA) and filter pattern (collapsible sidebar, quick filters, pill chips, tag tree with checkboxes).
- Notes to carry into the doc: the repo already has a generic filterable-list component (see brainstorms/2026-07-16-generic-filterable-list-component.md) and tag tree-list work; the Stitch screen's price-class buttons are `rounded-lg`, but local rule says controls are pills, so the doc should say pill. Align wording with those existing components.
- Flags: none

### Q13 — Extras from Stitch's "Craft Workbench" design system
- Asked: which of tertiary role / input+checkbox+radio specs / layout details to merge?
- Captured: user chose **tertiary color role** and **input, checkbox and radio specs**. NOT merged: layout details (grid margins, rail width, 4px dash-gap), and Stitch's Noto Serif font substitution (stays Fraunces).
- Flags: none

### Q14 — Merge defaults
- Asked: OK to keep all local sections (motion, voice, a11y, do's/don'ts), dark cards `#2B2723`, English, Fraunces?
- Captured: user chose **defaults are fine**. Merge on top of local DESIGN.md, rewrite only contradicted lines (elevation, shapes, colors, don'ts), show diff before writing.
- Flags: none

### Q15 — Pagination on result lists (asked after building the Winkels page)
- Asked: keep infinite scroll or switch to numbered pages ("Page 1 of 3")?
- Captured: user chose **keep infinite scroll**. The Stitch pagination footer is intentionally NOT built. Reason it was non-trivial: Amplify lists only expose a forward `nextToken`, no total count.
- Flags: none

## Final merge plan (for DESIGN.md)
- Add `rounded.card: 12px`; cards 12px, controls stay pill; remove "sharp cards" polarity text.
- Add shadow tokens (`paper-subtle`; `paper-lifted` for hover/overlays if wanted); remove "No box shadows anywhere" and `elevation: 0` language.
- Light card surface -> `#FFFFFF`; dark unchanged.
- Add `WashiTape` component spec: decorative, no text, palette-only (terracotta / olive / kraft tan), stable per-card color and -3..3deg rotation, flat strip over top edge or 45deg corner (author card), half on canvas half on card, semi-transparent allowed, no backdrop-blur. Applied to featured cosplayer, author info card, all cards in results grids.
- Add standard card footer (1px top border, upvotes, comments count, link; no stars).
- Add page header and filter patterns (controls pill-shaped).
- Add tertiary role (ochre) and input/checkbox/radio specs.
- Memo/tip callout: white card + terracotta accent.
- Rewrite Overview/Do's/Don'ts: ban list becomes "no backdrop-blur, glass panels, gradient blobs".
- NOT adding: post-it surface, logo rule, Stitch layout details, Noto Serif.
- Also fix code later: `v-card` elevation/shadow, radius token, white card color, `.tactile-card`.

## Open flags (pending input)
- Where tape must NOT appear (admin lists, dialogs, dense tables, mobile widths?) -> user, when implementing.
- Shadow values: use Stitch `paper-subtle` as-is, and is `paper-lifted` used for hover? -> user / during implementation.
- Local `README`/Copilot mirror (`.github/copilot-instructions.md`) may reference DESIGN.md rules; check sync when merging -> Claude.
