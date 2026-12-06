# CosplayResources — Full Site UX Review

Reviewed at a 1920×1080 desktop viewport (plus a 390×844 mobile spot-check), using Playwright to navigate the live app at `http://localhost:5173/`. Pages covered: Home, News (list + detail), Tips (browse, add wizard, editor, detail, comments), Stores (browse, add wizard, detail, comments), Profile (view + edit, incl. a real saved edit), Settings (full page, every section), Dark Mode (spot-checked across Home/Tips/Stores/detail/wizard/Settings), Login/Signup, and 404. Test data (2 tips, 1 store, 2 comments) was created live to exercise real content states, a real profile field was edited/saved/verified/reverted, and an automated accessibility audit (axe-core, WCAG 2.0/2.1/2.2 AA rulesets) was run against Home, Tips, Settings, Profile edit, and Login.

Legend:
- **Should fix** — real bugs, accessibility blockers, or broken/inconsistent behavior. Fix soon.
- **Could fix** — inconsistencies, missing feature-parity, or rough edges worth addressing.
- **Nice to have** — polish items, low-impact/low-effort improvements.

---

## Should Fix

1. **Page scrolling is broken for keyboard users (global).** Scrolling happens on `<body>` (`overflow-y: auto`) instead of `<html>`, which is pinned to 100vh. Browsers scroll `document.scrollingElement` (`<html>`) by default when nothing specific has focus, so `Page Down`/`Page Up`/`Home`/`End`/`Space` do **nothing** until the user clicks into the page first. Confirmed on Profile; the layout is shared so this affects every page.
2. **Dark mode: `<body>` background stays light-cream instead of switching dark.** `body { background-color: var(--color-surface); }` in `style.css` reads `--color-surface` from `:root` (light theme), but the dark override (`.v-theme--dark { --color-surface: #211E1B; ... }`) is scoped to a Vuetify wrapper `div` that is a **descendant** of `<body>`, not an ancestor — so the override never reaches `<body>` itself. Confirmed via `getComputedStyle`: body background stays `rgb(245,239,230)` even with Dark active. Result: a visible light-cream strip below page content on every page in dark mode (confirmed on Home, Tips, Stores, Settings). Fix: toggle a class on `<body>`/`<html>` itself, or move the `:root`-level color variables so the theme class is an ancestor of `body`.
3. **`/login` doesn't redirect authenticated users, `/signup` does.** Visiting `/login` while signed in shows the full sign-in form again; `/signup` correctly bounces to Home. Inconsistent route guards. The login page also keeps the full nav rail + top bar visible instead of a focused auth layout.
4. **Icon-only buttons missing accessible names**, found in five places (screen readers announce these as blank buttons; confirmed both manually and via axe-core "button-name"/"link-name", critical/serious):
   - Nav-drawer rail-collapse toggle *and* the separate app-bar hamburger toggle (`App.vue` ~L115 and the `.v-app-bar-nav-icon` button — two distinct unlabeled buttons)
   - Tip detail page: favourite/heart button and "…" kebab menu
   - Tips & Stores browse pages: grid/list view-toggle buttons (shared `FilterableResourceLayout`)
   - Tips browse: the floating "+" add-tip button is an icon-only `<a href="/tips/add">` link with no accessible name
5. **`SelectableOptionCard.vue` is not keyboard/screen-reader operable.** Each option is a plain `v-card` with only `@click` — no `role`, `tabindex`, keydown handler, or `aria-checked`/`aria-pressed`. This breaks the Tip wizard's "Time Required" and "Budget Impact" steps *and* the Settings page's Color Theme / Default Page pickers (same component, 2 usages, one fix covers both).
6. **Tip wizard's "Go straight to editor" link is a bare `<a>` with no `href`** (uses `@click.prevent`) — not keyboard-focusable, not announced as a link. Should be a real button.
7. **Console warnings present on virtually every page** (cheap, high-value fixes):
   - `src/router/index.ts` (multiple lines) — deprecated `next(value)` navigation-guard callback style; return the value instead.
   - `App.vue:50` — sets `theme.global.name.value` directly; use `theme.change(...)`.
   - `SafetyWarningsInput.vue:53` — deprecated `dense` prop on `VRow`; use `density="comfortable"`.
   - A genuine bug: `"Invalid keyframe value for property transform: translate(0px, 0px) scale(NaN)"` during a page/wizard transition — a NaN scale can cause visible glitches; needs root-causing.
8. **Mobile (390px): the floating "+" add button overlaps the last tip card**, covering its warning badge and favourite icon when the list is short. Needs bottom padding/scroll-margin reserved for the FAB.
9. **Skill-level star rating has zero gap between stars.** `SkillLevelDisplay.vue` hardcodes `density="compact"` on `v-rating` (the `compact` prop only changes icon size, not density). Verified via `getBoundingClientRect`: each star is exactly 13px wide and the next starts exactly 13px later — items sit pixel-adjacent with no breathing room, reading as one solid blob instead of 5 distinct stars. Affects both Tips overview cards (13px, worst) and the tip detail page (18px). Fix: use `density="default"`/`"comfortable"` and vary only `size` via the `compact` prop.
10. **Mobile (390px): brand name truncates mid-word to "CosplayRe…".** The app-bar title's container (`.v-toolbar-title__placeholder`) is only ~127px wide at this viewport, and the link is `white-space: nowrap` with no responsive shrink — cuts off the logo on one of the most common phone widths (iPhone 12/13/14 class).
11. **Nav rail items misuse ARIA roles/attributes (axe-core, critical, "aria-allowed-attr"/"aria-required-children"), on every page.** The rail's `v-list-item`s render as `<a role="link" aria-selected="true|false">` — `aria-selected` isn't valid on `role="link"`. Additionally the rail's outer container has `role="list"` but its children carry `role="link"`/`"separator"` instead of the required `role="listitem"`, so the list structure is invalid and won't be announced correctly by screen readers. The same underlying `v-list-item` misconfiguration also affects the 3 "Recent Tips/Stores/Comments" lists on the Home dashboard.
12. **User avatar images have no `alt` text anywhere** (axe-core, critical, "image-alt"). Confirmed missing on the nav-bar avatar menu, Profile view page, and the Profile edit page's both the display avatar and the avatar-uploader preview. Needs `alt="{username}'s avatar"` (or similar).
13. **Breadcrumbs render an `<a>` nested inside another `<a>` (invalid HTML).** Vuetify's `v-breadcrumbs` already wraps each item with a `to` prop in its own anchor, but `AppBreadcrumbs.vue`'s custom `#title` slot additionally wraps the item in a `<router-link>` — producing `<a class="v-breadcrumbs-item--link"><a href="/">Home</a></a>`. Nested interactive elements are invalid per the HTML5 spec and cause duplicate/unpredictable focus stops for keyboard and screen-reader users (surfaced via axe-core's "target-size" check exposing the nested pair). Fix: let only one of the two (Vuetify's own link, or the custom `router-link`) render the actual anchor.
14. **Settings: the "Creation wizard" toggle switch has no label** (axe-core, critical, "label" — `input#switch-v-24`). Screen readers announce only "checkbox, checked" with no indication of what it controls.
15. **The shared rich-text/markdown editor (Profile "About me", Tip/Store descriptions, comments) has two accessibility gaps** (axe-core, serious): (1) `aria-input-field-name` — the CodeMirror `role="textbox"` content region has no accessible name, so screen readers can't announce what the field is for; (2) `scrollable-region-focusable` — the editor's internal scroll container has `tabindex="-1"`, so keyboard-only users (no mouse wheel/trackpad) cannot scroll to reach overflowing content inside it. Both are one-component fixes that cover every place the editor is used.

## Could Fix

1. **Tips list has no sort control**, while the near-identical Stores list has a "Sort by" dropdown (Name A-Z/Z-A, Most/Least votes). Clear feature-parity gap.
2. **Stores quick filters are missing "My Stores"** — Tips has both "My Favourites" and "My Tips"; Stores only has "My Favourites".
3. **News list page doesn't reuse the shared filterable-list architecture** (`useTipList`/`useStoreList` + filters + `FilterableResourceLayout`) that Tips/Stores share. It has a bespoke `loadNews()` with `limit: 1000`, no pagination, no sort, no grid/list toggle.
4. **Dead code:** `NewsGridView.vue` and `NewsListView.vue` are never imported anywhere — wire them up or delete them. Compounding this, Settings has a working "News View Mode" preference (grid/list toggle, persisted in `settings.ts`) that the actual News page never reads — changing it silently does nothing.
5. **Home "Recent Comments" card has no footer CTA**, unlike sibling "Recent Tips" ("Get Tips") and "Recent Stores" ("Explore Stores") cards in the same row.
6. **Home "Get Tips" and "Explore Stores" CTAs are not vertically aligned.** Confirmed via DOM measurement: a 52px vertical offset because the Tips card has 2 items and the Stores card has 3, and neither card pins its CTA to the bottom. All three dashboard cards should use a flex-column layout with the CTA pinned to the card bottom so footers line up regardless of item count.
7. **Store selectable chips (Price Range / Shipping Time / Ships From) lack `aria-selected`.** They're keyboard-focusable (`tabindex=0`, standard Vuetify `v-chip`) but have no `role="option"`/`aria-selected` reflecting selection state, so screen readers can't announce what's picked.
8. **Store "Save" validation errors don't scroll into view.** If a required field (e.g. Tags) is missed and the user has scrolled to the Save button on this long form, the inline error appears off-screen and the failed submit looks like nothing happened.
9. **Profile page: Stores section has no "View store" link**, unlike the Tips section's "View tip" link — only the external site URL is clickable.
10. **Grid/list view-toggle button group has noticeably less corner rounding than every other button in the app.** `ViewModeToggle.vue`'s `v-btn-toggle` only gets an 8px radius (Vuetify forces `rounded="0"` on buttons inside any `VBtnToggle` by global default), while the app-wide `VBtn` default is `rounded="xl"` (very pill-shaped) used almost everywhere else. Next to that aesthetic, this control reads as a flat-edged rectangle. Recommend bumping to `rounded="pill"`/`"xl"` to match, or explicitly documenting icon-button-groups as an intentional sharp-edged exception.
11. **Two separate buttons do the exact same thing:** the hamburger icon in the top app bar and the small "›" chevron inside the nav rail both toggle the identical rail expand/collapse state (verified independently). Redundant controls in two different corners of the screen add visual noise and can make users wonder if they behave differently.

## Nice to Have

1. Home dashboard card titles ("Recent Tips/Stores/Comments/News") are plain `div`s, not real headings — minor heading-hierarchy gap for screen-reader navigation.
2. On very large screens (1920px+), the dashboard content caps at Vuetify's ~1400px default max-width, leaving big unused side margins — consider a wider container or a 4th card column at very large breakpoints.
3. News list cards are much plainer (no thumbnail/tags/vote badges) than Tips/Store cards — likely intentional since News is editorial, but worth a deliberate pass if it should feel part of the same card system.
4. The comment box uses the full rich-markdown editor (bold/italic/table/code/image/emoji/prettier) — feels heavy for a quick comment. Consider a lighter input, reserving the full editor for tip/store content.
5. The mobile navigation drawer's scrim is fully transparent — tapping outside the drawer does correctly close it (verified), but there's no dimming/backdrop while it's open, so it isn't visually obvious the rest of the page is inert underneath. A subtle dark scrim would match typical mobile drawer conventions.

---

## Dark Mode

Spot-checked Home, Tips (list/detail), Stores (list/detail), the Store add wizard, and Settings with Dark mode enabled via Settings → Appearance:

- Theme colors, card surfaces, text contrast, tags, and form fields all switch correctly and remain readable everywhere checked.
- The character mascot artwork in wizards (transparent PNG) looks fine against the dark background.
- The one real bug found is the `<body>` background issue logged above (Should Fix #2) — it repeats on every page since it's a global CSS scoping issue, not a per-page problem.
- No other dark-mode-specific contrast or readability issues were found.

## Navigation Pattern Discussion

You asked whether the current left icon-rail (collapsible, Home/Tips & Tricks/Stores/News/Admin) is the right navigation pattern. Verdict: **the rail itself is a reasonable fit and doesn't need to be replaced** — but a few details around it should be cleaned up:

- **Item count favors a rail.** With only 5 top-level destinations, a rail (versus a full sidebar, top tabs, or bottom nav) is appropriate — it stays out of the way when collapsed and the icons are legible/distinct enough (home, lightbulb, shop, newspaper, shield) to recognize at a glance.
- **Tooltips work well.** Hovering a collapsed icon shows its label ("Tips & Tricks", etc.) via Vuetify tooltips — good discoverability for a first-time user on desktop.
- **Active-page highlighting works** (the current route's icon/label is shown in the accent color when the rail is expanded).
- **Mobile correctly swaps to a full overlay drawer** with text labels — a standard, appropriate pattern for narrow viewports.
- **The redundant expand/collapse toggle (Could Fix #11 above) is the main flaw** — having two different buttons do the identical thing is the sort of small inconsistency that erodes trust in an otherwise clean nav. Suggest removing the app-bar hamburger and keeping only the rail's own chevron (or vice versa), rather than swapping the whole pattern.
- The rail's underlying ARIA roles need fixing regardless (Should Fix #11) — that's a correctness issue independent of whether the rail pattern itself is right.
- If the app grows well beyond ~6-7 top-level sections, a rail this narrow (collapsed) will run out of room and a full sidebar or grouped/nested rail would be worth revisiting — but that's not the situation today.

## Accessibility Audit (axe-core)

In addition to the manual keyboard/screen-reader spot checks from the original pass, an automated audit was run with axe-core (WCAG 2.0 A/AA + 2.1 AA + 2.2 AA rulesets) against Home, Tips, Settings, Profile edit, and Login. Findings are folded into the Should Fix list above (items 4, 11-15); summary of what axe caught that manual review had missed:

- Invalid/misused ARIA on the nav rail (`aria-selected` on `role="link"`, missing `role="listitem"` children) — present on every single page.
- Missing `alt` text on every avatar image site-wide.
- An unlabeled form control in Settings (Creation wizard toggle).
- Two accessibility gaps in the shared markdown editor (no accessible name, unfocusable scroll region) — affects Profile bio, Tip/Store descriptions, and comments alike.
- A genuinely invalid HTML pattern in the breadcrumb component (nested anchors).
- Two additional icon-only controls without accessible names (app-bar hamburger, Tips FAB link) beyond the ones already found manually.

Automated tools like axe only catch ~30-40% of real-world WCAG issues (per general accessibility testing guidance) — the remaining manual findings from the original pass (keyboard-only wizard steps, focus order, `aria-checked`/`aria-pressed` state, scroll-into-view on error) are still the majority of what's listed under Should Fix/Could Fix and are not things axe can detect on its own.

---

*Test data created during this review (safe to keep or delete): 2 tips ("Painting metallic armor with acrylics", plus a pre-existing "How to properly solder"), 1 store ("Example Domain"), and 2 comments (one on a tip, one pre-existing on a store). A profile nickname edit was also made and saved, then reverted back to "Koen" — save/persist flow confirmed working correctly, including its success toast.*
