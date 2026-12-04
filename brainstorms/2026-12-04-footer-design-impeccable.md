# Footer, Privacy settings and embed placeholder: design direction (Impeccable)
Date: 2026-12-04 · Input: `brainstorms/2026-12-04-footer-and-cookie-notice.md` (DECISIONS SO FAR = contract), `PRODUCT.md`, `DESIGN.md`, `src/App.vue`.
Method: Impeccable `shape` (discovery already done in the capture file, so no interview) then a critique of three directions against DESIGN.md and the product principles. Design only, no code touched. Not legal advice: copy marked (L) needs the privacy-lawyer pass.

## 1. Brief (shape)

- **Mode**: Operate. Footer, settings panel and placeholder are task chrome. Ambition = precision and restraint; brand lives in details (seam, serif, kraft surface), not decoration.
- **Job**: footer = (a) legal and operator links, (b) a way to contribute, (c) the one place for language, theme and privacy choices. Never a second nav.
- **Who/when**: a cosplayer at the end of a tip or store page, on a phone in a build session or at a desk. Calm, not hunting. The footer is found by scrolling to the end, so it must be short and scannable, not a sitemap.
- **Success**: contribute links get seen (the product's goal is contribute-back); legal links are findable in one glance; withdrawing an embed choice is as easy as giving it.
- **Anti-goals**: no cookie banner, no nav repeat, no clip-art (no scissors, thread spools, sewing icons), no new washi/wire inside chrome, no second ink button.
- **Visual authority**: DESIGN.md "Craft Workbench" is the incumbent; extend it, do not replace it. Chrome (app bar, drawer) = Raised Kraft `surface`; content = paper cards. The footer is chrome.

## 2. Footer: three directions

All three: same content, same `<footer>` landmark, same i18n keys. They differ in surface, density and where craft shows.

### Content (shared, in this order)

| Group (label) | Links |
|---|---|
| **Contribute** | Add a store · Write a tip · Bugs & ideas (GitHub issues) |
| **Find us** | Contact · Instagram · TikTok · Facebook |
| **Small print** | Privacy statement · Terms & rules (terms of use + community rules) · Cookies & storage · About |
| **Settings row** (not links) | Language EN / NL · Light/dark switch · Privacy settings (button, opens panel) |
| Brand block | "Cosplay Resources" wordmark + one sentence (L: claims about the operator) + © line |

Order rationale: Contribute first because contributing is the product's success metric; legal last in the reading order but still in plain sight; settings are their own row because they are state, not destinations.

### Direction A: "Colophon" (kraft strip, bracketed by a seam)

- **Surface**: full-width `surface` (Raised Kraft) strip, no card, no shadow. Top edge = 2px dashed `line-strong`, the mirror of the app bar's dashed foot, so the page is bracketed by the same seam top and bottom.
- **Layout 1280**: inner width follows `app-bar-content` (1000px at 1280). Brand block left (about 4 of 12 cols); three link groups right in equal columns. A barely-there dashed divider (1px, `line-strong` at 35%, the nav-link divider) then the settings row: controls left, © right.
- **Type**: wordmark Fraunces 18/700 ("Cosplay" in `primary`, black weight, like the logo); group labels Work Sans label-caps 12/700 uppercase, medium emphasis; links Work Sans 14/500 high emphasis; blurb and © 14 and 12 at medium emphasis. Nothing below 12px.
- **Craft language**: surface colour, dashed seam, Fraunces wordmark, paper grain from the shell. No tape (tape attaches content to the page; chrome needs no attaching).
- **Strength**: reads as the app bar's twin; adds no new surface type; cheapest to build and verify in both themes. **Weakness**: quietest option, so the contribute calls rely on position and clay icons, not on weight.

### Direction B: "Taped label" (one paper card at the foot)

- **Surface**: one centred `paper` card (12px, hairline, paper shadow) taped with a sibling `WashiTape` (seed `footer`), inside the container width. Groups inside as three columns; the settings row sits in the grid-card footer-strip pattern (`border-t border-line bg-on-surface/[0.02]`).
- **Strength**: most literally on-brand, strong identity, follows the One Paper Rule. **Weakness**: a card at the bottom of every page competes with the content cards above it and invites the question "is this a tip card?"; tape on every page becomes wallpaper; the card makes the footer taller (padding 24 plus card margin); wiring it to the card above is impossible (the card above varies per page).

### Direction C: "Ledger" (two compact rows)

- **Surface**: `surface` strip, one invitation line in Fraunces italic 500 ("Know a shop we're missing? **Add it.** Got a trick? **Write it up.**", clay links), then all other links as one wrapping inline row with the nav's dashed 1px dividers, then the settings row.
- **Strength**: shortest on desktop (about 190px). **Weakness**: on a phone the inline row wraps raggedly, groups disappear (the eye cannot find "Instagram" vs "Privacy"), and 44px targets in a wrapping row either overlap or inflate to rows anyway. Reads like a link dump.

### Critique (score 1 to 4 per criterion)

| Criterion | A Colophon | B Taped label | C Ledger |
|---|---|---|---|
| Fits DESIGN.md without new rules | 4 | 3 (new use of tape on a footer; DESIGN lists tape for content cards) | 4 |
| Does not compete with content | 4 | 2 | 4 |
| Scannable groups on a phone | 4 | 3 | 1 |
| Contribute visible | 3 | 3 | 4 |
| Height on phone / desktop | 3 (about 600px / 320px) | 2 (about 700px / 380px) | 3 (about 520px / 190px) |
| Distinct, not generic | 3 | 4 | 2 |
| Effort / risk both themes | low | medium | low |

### Recommendation: A "Colophon"

- It is the only option that is chrome-consistent (same surface and seam as the app bar), keeps cards for content (One Paper Rule intact), groups links so a phone user can find "Instagram" or "Privacy" in one glance, and costs one new component with no new tokens.
- The contribute weakness is fixed with order (first group) and two clay icons (`mdi:store-plus-outline`, `mdi:lightbulb-on-outline`), not with a button; the Ink Button Rule (one per view) stays untouched.
- Steal from C: the sentence-case invitation tone in the brand blurb ("built by everyone who adds to it"). Steal from B: nothing in the footer itself; B's footer-strip pattern is reused inside the placeholder.

### Footer anatomy (Direction A)

**1280px (container 1000px)**

```
= = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = =   2px dashed line-strong
 Cosplay Resources            CONTRIBUTE        FIND US          SMALL PRINT
 Stores, materials and        + Add a store     Contact          Privacy statement
 know-how from cosplayers,    * Write a tip     Instagram  ^     Terms & rules
 for cosplayers. Built by     Bugs & ideas ^    TikTok     ^     Cookies & storage
 everyone who adds to it.                       Facebook   ^     About
 - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -   1px dashed, 35%
 [EN|NL]  (sun/moon)  [shield Privacy settings]          (c) 2026 Cosplay Resources
```
(^ = external link icon.) Height about 320px. Page background `background`, strip `surface`.

**375px (content width 343px)**

```
= = = = = = = = = = = = = = = = = =
 Cosplay Resources
 Stores, materials and know-how from
 cosplayers, for cosplayers.
 CONTRIBUTE         FIND US
 + Add a store      Contact
 * Write a tip      Instagram ^
 Bugs & ideas ^     TikTok ^
                    Facebook ^
 SMALL PRINT
 Privacy statement  Terms & rules
 Cookies & storage  About
 - - - - - - - - - - - - - - - - -
 [EN|NL]            (sun/moon)
 Privacy settings
 (c) 2026 Cosplay Resources
```
Height about 600 to 640px (under one 812px viewport; it is the end of the scroll). Link rows 44px.

### Responsive rules

| Width | Behaviour |
|---|---|
| under 600 | Brand block full width (blurb shortened to one sentence). Contribute and Find us side by side (2 cols). Small print below as 2x2. Settings row: language left, theme right, "Privacy settings" on its own line (text button, no icon so the NL label "Privacy-instellingen" never wraps oddly). © last. |
| 600 to 1144 | Brand block full width on top; the three groups in 3 equal columns (about 213px at the 700px container); settings row in one line. |
| 1145 and up (`lg`, same as the nav switch) | Brand left, groups right (layout above). Container widths follow the page (1000 / 1400 / 2000), through `app-bar-content`, so footer edges line up with the app bar and the cards. |
| 320 / 200% zoom / text spacing | Groups collapse to one column; nothing clips; no horizontal scroll (WCAG 1.4.10, 1.4.12). |

### Shell integration (`src/App.vue`)

- `AppFooter` renders after `v-main`, outside `router-view` and its `v-fade-transition`, so it does not flash on every route change. Shell becomes a flex column with `v-main` taking the remaining height (`flex-1`), so a short page (empty state, 404) pins the footer to the bottom of the viewport, never mid-screen.
- Shown when `showAppChrome`; for `hideAppChrome` routes (login, forgot-password, signup, complete-profile; also logout, which is transitional) render `AuthLegalLine` instead (section 3). One switch in `App.vue`.
- Footer sits inside the shell, so the paper-grain overlay covers it once, like everything else; do not add grain to the footer.
- `z-1` like `v-main` so grain `::after` and the footer stack the same way.
- Risk to handle: on phones list pages carry a fixed round "+" button (bottom right) and editors a sticky `editor-action-bar`. Give the footer `pb-20` below 600px and a `scroll-padding-bottom` on the page so the last footer row and focused footer links are never covered (WCAG 2.4.11 Focus Not Obscured).
- Mobile drawer is unchanged; the footer is not duplicated in it (the drawer lists nav only).
- Do not add "back to top". Out of the brief; skip link plus `End` key cover it.

### Controls in the settings row

- **Language**: compact two-segment pill "EN | NL", same round-ended pill language as `ThemeToggle` (border, round thumb or tint on the active segment). Not `LanguageSelect` (a labelled bottom-sheet select is too heavy for two options). Buttons with `aria-pressed`; accessible names "English" / "Nederlands" with `lang="en"` / `lang="nl"` on each; visible text is "EN" / "NL". Writes to the same Users setting as the Preferences page (one source: `useSettings`), so both stay in step. 44px tall.
- **Theme**: reuse `ThemeToggle` unchanged. It is 28px tall, so wrap it in a 44px hit area (padding or an expanded pseudo-element) and put a visible word beside it on wider screens? No: the sun/moon pill is already understood and the app bar uses it bare; keep bare, give the wrapper the 44px target. Its `role="switch"` and name "Dark mode" are already right.
- **Privacy settings**: `<button type="button" aria-haspopup="dialog">`, text-variant (no fill, transparent border: DESIGN "icon and text buttons"), 44px, shield-check icon from 600px up, Work Sans 14/600. It is a button, not a link, and is styled like one of the family of utility controls, not like the link lists, so it reads as "an action".
- Language and theme show for guests and members alike; they persist locally for guests (settings cache), in the account for members.

### Copy (EN with suggested NL; keys are proposals)

| Key | EN | NL |
|---|---|---|
| footer.contribute | Contribute | Doe mee |
| footer.addStore | Add a store | Winkel toevoegen |
| footer.writeTip | Write a tip | Tip schrijven |
| footer.bugsIdeas | Bugs & ideas | Bugs & ideeën |
| footer.findUs | Find us | Volg ons |
| footer.contact | Contact | Contact |
| footer.smallPrint | Small print | Kleine lettertjes |
| footer.privacy | Privacy statement | Privacyverklaring |
| footer.terms | Terms & rules | Voorwaarden & regels |
| footer.cookies | Cookies & storage | Cookies & opslag |
| footer.about | About | Over ons |
| footer.privacySettings | Privacy settings | Privacy-instellingen |
| footer.blurb | Stores, materials and know-how from cosplayers, for cosplayers. Built by everyone who adds to it. (L) | Winkels, materialen en kennis van cosplayers, voor cosplayers. Gebouwd door iedereen die iets toevoegt. |
| footer.newTab | (opens in a new tab) | (opent in een nieuw tabblad) |

"Terms & rules" is deliberately short so two columns fit at 375px; the page behind it is titled "Terms of use & community rules". "Add a store" and "Write a tip" link to the add routes; for guests the existing route guard sends them to sign in and back (do not hide the links for guests: they are the invitation to join).

## 3. Slim legal line (login, signup, forgot password, complete profile)

- One centred line under the form, in normal flow (never `fixed`/`sticky`: it must not cover wizard buttons or the phone keyboard): **Privacy statement · Terms** (EN) / **Privacyverklaring · Voorwaarden** (NL).
- Type Work Sans 14/500, medium emphasis (5.5:1 on the page in light, 7:1 in dark); hover and focus go clay with the standard ring. Separator: a 1px dashed vertical (the nav treatment), `aria-hidden`.
- Rows 44px high (`min-h-11`, padding, not margin), 16px above the line. `<nav aria-label="Legal">`, links open in the same tab; on signup, which has unsaved wizard state, open them in a new tab with the "(opens in a new tab)" text so no one loses entered data.
- No language or theme controls here (out of scope; the app bar is hidden on these pages by design). Note for the owner: a guest on login cannot switch language; that is an existing gap, not a footer regression.
- Reuse the same link components and keys as the full footer's Small print group; label shortened ("Terms").

## 4. Privacy settings panel

### Container and entry

- Opens from the footer button (and from the "Privacy settings" link inside the placeholder's confirmation line, and from a button on the Cookies & storage page so that page is not a dead end).
- Desktop: `v-dialog`, max-width 560px, standard overlay paper look (card colour, 1px `line-strong`, 8px radius, paper-lifted). Phones: bottom sheet via the existing bottom-sheet components (`BottomSheetPanel`), content scrolls inside 90% height. Same content, same component for both.
- **No washi, no wire** on dialogs (DESIGN: don't tape or wire dialogs). Craft language = dashed seams between groups and a Fraunces title.
- **No Save button.** Every switch applies the moment it moves and persists on this device. A Save button would imply a pending, bundled consent. The only buttons: header close (icon, `aria-label` "Close") and a tonal "Close" at the foot (phone thumb reach). Not ink-filled: the panel has no main action, and an ink "Accept" is exactly the pattern this design refuses.

### Structure (top to bottom)

```
[shield icon] Privacy settings                                      [x]
Embedded videos and posts come from other companies.
They only load when you allow it.
- - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -
EMBEDDED CONTENT                              (Turn all off)  <- only when any is on
 YouTube      Videos. YouTube can set cookies    [switch] Ask each time
              and sees your IP address.                    / Always load
 Instagram    Posts and reels. ...               [switch]
 TikTok       Videos. ...                        [switch]
 Saved on this device. Off means a placeholder you tap to play.
- - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -
WHAT THIS SITE STORES ON YOUR DEVICE
 Login session       Keeps you signed in. Needed for the site to work.
 Theme and language  Remembers light or dark and EN or NL.
 Your choices here   The switches above.
 All of this lives in your browser's local storage. We set no cookies of our own.
- - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -
WHAT WE MEASURE
 Errors and page speed, so we can fix problems. Which pages are
 visited, counted in our own Amazon Web Services account, without cookies.
 Nothing here is used for advertising or follows you to other sites.
 Read the full Cookies & storage page   ·   Privacy statement
                                                              [ Close ]
```

### Details

- **Title** `h2` Fraunces 20/700 (section title) with a clay icon, as every section card; focus lands on the title (`tabindex="-1"`) when the dialog opens so a screen reader hears context first, not a random switch. Focus returns to the trigger on close.
- **Provider rows**: one per allow-listed provider, generated from the same allow-list that the markdown sanitizer uses (single source of truth; a new provider = a new row, nothing else). Row = provider name (Work Sans 14/600), one plain line of what it means (caption, medium emphasis), switch on the right. The entire row is the label, so the touch target is the whole 44px+ row, not the 36x20 track. State is also written in words next to the switch ("Always load" / "Ask each time"), never colour or thumb position alone.
- **Switch**: the global flat pill (clay track when on). Off by default; no pre-ticked state ever; no master "allow all" switch (UX agent verdict). "Turn all off" text button appears only while at least one is on (withdraw in one tap).
- **Live feedback**: `aria-live="polite"` region announces "YouTube: ask each time" or "YouTube: always load". Visible confirmation is the switch plus word; no toast per toggle (noise).
- **Two reading blocks** ("stores", "measures") are plain `dl` and paragraphs, no toggles. Do not offer a switch for measurement that does nothing, and do not use the word "cookies" for local storage (it is accurate to say we set none (L)). If Google Analytics or any consent-needing tool ever arrives, a fourth group with a real switch is added here and a banner becomes a separate decision (captured as out of scope).
- **Voice**: second person, short, no "we value your privacy", no "partners", no category names from consent-management jargon ("strictly necessary", "targeting"). Sentences a hobbyist can read in the 10 seconds they will give it.
- (L) Sentry is a third party that receives error reports; either name it in "What we measure" ("error reports go to Sentry") or leave the named detail to the Cookies & storage page. Recommendation: name it there, keep the panel generic.
- **Per device**: choices are stored on this device (browser), not on the account. Say it ("Saved on this device"). It is the more honest default for consent and works for guests.

### States

- Default (all off), some on, all on (the "Turn all off" button), provider list long (scrolls inside the dialog; title and close stay visible), reduced motion (no slide; instant fade), offline (nothing here needs the network).

## 5. Embed placeholder (inside tip markdown)

### Anatomy

An inner tile in the established inner-tile language: 8px corners, 1px `line` border, overflow clipped, no shadow (it sits inside the article card; no card in a card, no tape).

```
+-----------------------------------------------+
|                                               |
|              [   (>)   ]   <- play, centred    |  poster: self-hosted image,
|                                               |  provider-native aspect ratio
+-----------------------------------------------+
| YOUTUBE VIDEO                                 |  label-caps, medium emphasis
| How I made a 3-piece pauldron in an evening   |  Fraunces 16/700, up to 2 lines
| Playing loads this video from YouTube, which  |  14px, medium emphasis, ALWAYS visible
| can set cookies and sees your IP address.     |
| - - - - - - - - - - - - - - - - - - - - - - - |
| [ ] Always load YouTube videos    Open on YouTube ^ |  footer strip
+-----------------------------------------------+
```

- **Poster + play = one real `<button>`**. The whole poster is the target. Accessible name: "Play video: {title}, from YouTube". It is `aria-describedby` the visible privacy sentence, so a screen reader hears what pressing it does. A tap = consent for this embed + load + autoplay (autoplay is allowed because it follows the user's gesture). No "Load" then "Play" two-step.
- **Play affordance**: a 64px round (56 on phones; target is the whole poster anyway) in `card` colour with an Ink play glyph and a 1px `line-strong` border, echoing the theme toggle's thumb. Not clay-filled (terracotta never fills a control), not ink-filled (one ink button per view belongs to the page). Hover: border to Deeper Clay (150ms); no scale. Reduced motion: no transition.
- **No text over the image.** Title, provider and sentence sit in the caption band on `bg-background/40` (the related-rows tint), so contrast never depends on the poster.
- **Footer strip** uses the grid-card strip pattern: hairline above, 2% ink tint, 12px to 14px text. Left: the checkbox. Right: "Open on {provider}" link with external-link icon (same-tab-safe: `target="_blank" rel="noopener noreferrer"` plus the new-tab text for AT).
- **Checkbox "Always load {provider} videos"**: a real checkbox, unchecked, label clickable, whole row 44px. Rule: ticking it changes nothing by itself; it is saved at the moment of the tap on play (consent is the tap; the box widens its scope). Live region says nothing until play, then "YouTube will load automatically from now on. Change this in Privacy settings." with that last phrase a link to the panel. It can never be consented by accident, and it is not hidden if you only want a one-off.
- **Poster and title**: fetched at save time and stored on our own storage (no hotlinking; no provider request on render). Missing poster: the empty tile (clay at 6% tint, provider glyph centred) with the title in the caption. Missing title: provider name plus the host.
- **Portrait providers (TikTok, Instagram reels)**: on phones, poster capped at 60vh and centred inside the tile; from 600px the poster sits left (max 240px wide, native ratio) and the caption on the right. Landscape providers (YouTube) are always stacked: poster on top at 16:9.
- **After consent**: the poster stays in place with a spinner until the iframe fires `load`, then the iframe replaces it in the same box (stable ratio, zero layout shift). Focus moves into the titled iframe, and a polite live region says "YouTube video loaded". Caption collapses to a one-line row under the player: "{provider} · Open on {provider} · Privacy settings", so withdrawing is reachable in context. No autoplay on load for users who already chose "always load" (they did not tap play; autoplay without a gesture is also blocked).
- **Already "always load"**: no placeholder at all, the iframe renders with the slim caption row. Others on the same page stay as placeholders until their provider is allowed.
- **Failure** (provider blocked, ad blocker, offline): the tile returns to a calm state with "Couldn't load from {provider}." plus Retry and "Open on {provider}"; error text in Brick with an icon (not colour alone).
- **Dark theme**: tile border `line`, caption band darkens toward `background`; play circle takes the dark card colour with the light ink glyph and a `line-strong` border; poster is never dimmed or filtered.

### Responsive

| Width | Tile |
|---|---|
| 375px (article content about 295px) | Poster 16:9 (about 166px tall), caption stacked: kicker, title (2 lines), sentence (3 lines), then checkbox row (44px) over "Open on ..." row (44px). About 410px tall in total. |
| 1280px (article content about 590px) | Poster 332px tall, caption below; the checkbox and the "Open on" link share one row in the strip. About 520px tall. |

### Placeholder copy

| EN | NL |
|---|---|
| Playing loads this video from YouTube, which can set cookies and sees your IP address. Nothing is sent before you press play. (L) | Afspelen laadt deze video van YouTube. YouTube kan cookies plaatsen en ziet je IP-adres. Voor je op afspelen drukt, wordt er niets verstuurd. |
| Always load YouTube videos | Altijd YouTube-video's laden |
| Open on YouTube | Openen op YouTube |

## 6. Accessibility (WCAG 2.2 AA)

### Contrast (computed from the theme tokens)

| Pair | Light | Dark | Need |
|---|---|---|---|
| Ink 87% on `surface` (footer links) | 9.7:1 | 9.3:1 | 4.5 |
| Ink 70% on `surface` (blurb, labels, ©) | 5.5:1 | 6.5:1 | 4.5 |
| Ink 70% on `background` (slim line) | 5.4:1 | 7.1:1 | 4.5 |
| Ink 70% on `card` (placeholder text, panel) | 5.7:1 | 6.3:1 | 4.5 |
| `primary` on `surface` (hover/active text, focus ring) | 4.9:1 | 5.8:1 | 4.5 / 3 |
| `primary` on `card` | 5.2:1 | 5.4:1 | 4.5 / 3 |
| `primary` on `background` (slim line hover) | 4.6:1 | 6.5:1 | 4.5 (passes narrowly in light; do not go lighter) |
| `line-strong` on `surface` (seams) | 1.8:1 | 2.0:1 | decorative only: fine |

- Disabled text at 38% (2.2:1 light) is exempt but must not be used for any footer link.
- **Boundaries of controls** (1.4.11, 3:1): `line-strong` is 1.8:1, so the language pill and the checkbox must not rely on it. Use the form-field border (Seam Tan blended with Ink, about 3.8:1 at 40% ink in light, 4.5:1 in dark) for the checkbox box and the language segments' outline. The existing theme toggle has the same 1.8:1 border; its meaning is carried by the sun/moon glyphs (70% ink, over 5:1) and the thumb position, which satisfies 1.4.11, but flag it for the next pass.
- **Focus ring**: 2px Deeper Clay at 2px offset on every footer control (the system default), 4.9 to 5.8:1 on `surface`. On the placeholder poster use a two-tone ring (2px clay outline plus an inner 2px `card`-colour halo) so one band contrasts with any image. Never remove the outline; links get `rounded-md` and a little horizontal padding so the ring is not cramped.

### Structure and semantics

- `<footer>` (contentinfo) once; one `<nav aria-label="Footer">` around the three link groups, each `<ul>` labelled by its group label (`aria-labelledby`); the settings row is a `role="group" aria-label="Settings"`, not nav.
- Group labels are styled text, not headings, so every page's outline does not end in three extra `h2`s. One visually hidden `h2` ("Site information") may head the landmark.
- External links (Instagram, TikTok, Facebook, GitHub): `target="_blank" rel="noopener noreferrer"`, icon `aria-hidden`, and visually hidden "(opens in a new tab)" in the link text.
- Privacy settings trigger: button with `aria-haspopup="dialog"`; the dialog has `role="dialog"`, `aria-modal`, `aria-labelledby` the title; Escape closes; Tab wrapped (the bottom-sheet component already does this); focus returns to the trigger.
- Switches: `role="switch"` with the provider name as label and the on/off words in the accessible name; changes announced politely.
- Language buttons carry `lang` on their own names; `document.documentElement.lang` is already updated by `App.vue`.

### Targets and input

- 44px minimum for every interactive footer element on coarse pointers (`pointer-coarse:min-h-11`); on fine pointers link rows may shrink to 36px (still above the 24px AA floor, 2.5.8) so desktop does not look like a phone list. Controls in the settings row stay 44px everywhere. Target size is made by padding, never margin, so neighbouring targets do not overlap.
- Consistent Help (3.2.6): "Contact" lives in the same place (Find us group, same order) on every full-footer page.
- Focus not obscured (2.4.11): footer bottom padding plus `scroll-padding-bottom` for the sticky editor bar and the fixed "+" button.
- Reduced motion: no transitions on any of this beyond 150ms colour; the placeholder spinner becomes a static "Loading" text.
- Reflow at 320px, text spacing, 200% zoom: single-column fallback; no fixed heights.
- Keyboard: global single-key shortcuts (`e`, `/`, `?`, `.`) are ignored inside overlays already; the panel is an open overlay, so no clash. No new shortcuts for the footer.

## 7. Anti-patterns (do not build)

- A consent banner, a cookie wall, a "We value your privacy" interstitial, or an ink "Accept all" next to a ghost "Reject" (equal weight or nothing).
- A master "load all embeds" switch or button; a pre-ticked box; the privacy sentence behind a tooltip or "i" icon; consent buried in "by playing you agree to the terms".
- A Save button on the Privacy settings panel; consent dark patterns of any kind (the Reject path must be one tap, same as accept).
- Repeating the site nav (Stores, Tips, News, Featured) in the footer; a four-column sitemap.
- Washi tape, wire, tape-labels or sewing/scissors/thread clip-art on the footer; a card-shaped footer; a gradient, blur or glass strip; shadow on the footer.
- Terracotta fills (buttons, bars, the play circle); hex values in components; colour-only state on switches or links.
- Social brand colours or Share-style big coloured icons; "Follow us" pushed above legal links; a newsletter form (not in the brief).
- Fixed or sticky footers, "back to top" floaters, a footer taller than one phone screen.
- Text over the poster image, hotlinked posters or title fetched at render time, autoplay without a tap, an iframe in the DOM before consent.
- Language and theme controls that are separate from the stored preference (a second source of truth); a `LanguageSelect` dropdown for two options.
- Giving the slim auth line a fixed position (covers wizard buttons and keyboards).

## 8. Open decisions for the owner

- Real contact address (or form), Instagram / TikTok / Facebook handles, GitHub issues URL: placeholders until given.
- Blurb wording and whether to say "run by one person" (operator is an individual; the Dutch-run versus wider-brand question is undecided in PRODUCT.md). Keep neutral until decided.
- Which providers are on the allow-list at launch (YouTube, Instagram, TikTok are named in the brief) and what poster each can supply.
- "Always load" applies on the tap (recommended) versus on ticking; it is per device, not per account.
- (L) Lawyer check: the privacy sentence, "we set no cookies of our own", naming Sentry, and that "Always load" local storage counts as consent storage.
- Slim line: new tab on signup/complete-profile (recommended) versus same tab.

## 9. Build breakdown (no code yet)

`AppFooter` (shell, groups, settings row) · `FooterLinkGroup` (label plus link list, takes raw items) · `LanguageSwitch` (EN/NL pill, binds `useSettings` Users language) · `PrivacySettingsDialog` (dialog on desktop, bottom sheet on phone) · `EmbedProviderRow` (switch row) · `EmbedPlaceholder` and `EmbedFrame` (rendered by `MarkdownRenderer` for allow-listed embeds) · `AuthLegalLine` (slim line) · wrapper to enlarge the `ThemeToggle` hit area. State: one `useEmbedConsent` composable (per-provider booleans in localStorage), read by both the dialog and every placeholder so they cannot drift. Keys under `footer.*`, `privacySettings.*`, `embed.*` in en and nl. E2E: guest sees footer; auth pages show slim line only; language and theme switch persist; placeholder loads nothing until tapped; panel switch off restores the placeholder.
