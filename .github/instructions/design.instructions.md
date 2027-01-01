---
applyTo: "src/**"
---

# Design System — "Kraft" (Warm Atelier / Workbench) Theme

This describes the visual design language: what it looks like and how/where to use it. For component architecture,
a11y patterns, and other non-visual frontend conventions, see `frontend.instructions.md`.

**Reference pages** — when in doubt, copy what the **stores** and **tips** pages do (list, detail and editor, plus the
shared components they use). They are the source of truth for this document.

## What it is

A craft-and-materials aesthetic: a kraft-paper page with white paper cards, hung with washi tape and twisted wire.
Warm, tactile, flat. Nicknamed the **"kraft" theme** internally.

- Cards are **white, 12px rounded, 1px bordered, with a soft paper shadow** — not sharp, not shadowless.
- Never reintroduce blur / `backdrop-filter` / translucent "glass" effects, gradient blobs, or heavy Material
  elevation. Depth is a hairline border plus the one soft `shadow-paper` shadow.
- The tactile details (tape, wire, dashed seams, paper grain) are decoration, never information: always
  `aria-hidden` / `pointer-events-none`.

## Where the theme lives

- **Colors** — one Vuetify theme (light + dark) in `src/plugins/vuetify.ts`. This is the only place to change a
  color.
- **Tailwind 4** (`src/styles/tailwind.css`) maps every Vuetify theme color to a Tailwind color
  (`bg-primary`, `text-on-surface`, `border-line`, `bg-card`, …). The values are raw RGB channels, so they flip with
  light/dark on their own — **there is no second copy of the palette**. Tailwind provides the utilities
  (`theme.utilities: false` in Vuetify), Vuetify provides the components.
- **Component defaults** (button look, card class, chip look, radii) live in the `defaults` block of
  `vuetify.ts`. Change a look there, not per usage.
- **Custom utilities and global rules** (`paper`, `wired-card`, `editor-layout`, form fields, popovers, switches)
  live in `src/styles/tailwind.css`.
- Style with **Tailwind utility classes** in templates. No scoped `<style>` blocks or inline `style=""` for things a
  utility covers.
- Never hardcode a hex value or a light-only/dark-only color in a component. Use theme colors
  (`color="primary"`, `text-medium-emphasis`, `border-line`).

## Palette

Defined in `vuetify.ts`. Tailwind name = Vuetify name.

| Token                      | Light     | Dark      | Use                                                    |
|----------------------------|-----------|-----------|--------------------------------------------------------|
| `background`               | `#F5EFE6` | `#211E1B` | Page (kraft cream / ink charcoal)                      |
| `surface`                  | `#FBF7F0` | `#2B2723` | App bar, nav drawer, chips, chrome                     |
| `card`                     | `#FFFFFF` | `#302B27` | Cards (`paper`), popovers. Dark card sits one step above `surface` so it stands off the page |
| `on-background`/`on-surface` | `#2A241E` | `#ECE4D8` | Text (ink)                                           |
| `line`                     | `#D9CDBB` | `#45403A` | Card borders, dividers, list-row borders               |
| `line-strong`              | `#C9B996` | `#5A5349` | Button, chip, popover and seam borders                 |
| `primary` (deeper clay)    | `#A8553A` | `#D9906E` | Terracotta for **text**: links, accents, icons, the active-nav underline, focus. Passes AA as small text. **Not** a button fill |
| `primary-darken-1`         | `#8F4A33` | `#C27C5B` | Text on a tinted-primary fill (selected chips)         |
| `secondary` (olive)        | `#5C6B3C` | `#92A66C` | Secondary accent                                       |
| `success`                  | `#5C6B3C` | `#92A66C` | Positive votes, "worked for me", check marks           |
| `error`                    | `#A83B28` | `#E8957E` | Negative votes, favourites (heart), destructive, required-missing |
| `warning`                  | `#B8842C` | `#D9A94F` | Drafts, safety warnings, admin                         |
| `info`                     | `#4E6E8E` | `#7FA3C2` | Informational                                          |

- **Emphasis levels** (Tailwind utilities on `on-surface`): `text-high-emphasis` (87%), `text-medium-emphasis`
  (70%, metadata and secondary text), `text-disabled` (38%).
- **Tints, not new colors**: use the theme color with opacity (`bg-primary/6`, `bg-warning/10`,
  `border-warning/50`, `border-error/35`) for soft fills and states.
- Keep text contrast AA. Muted metadata is `text-medium-emphasis`, never lighter.

### Where terracotta is used (and where it isn't)

- **Yes**: the two-tone logo ("Cosplay" in `primary`), the accent half of a page title, links, the kicker above a
  detail title, section icons, the underline of the current nav item, the focus ring, selected chips and switches,
  washi tape.
- **No**: button fills, and nav link text (neutral `on-surface`; hover turns it terracotta).
- Never put terracotta text on a terracotta tint except the selected chip, which uses `primary-darken-1`.
- Whole-element `opacity` is not a way to dim text (it drops contrast). Use `text-medium-emphasis`, or a tint.

## Typography

- **Fraunces** (serif, `font-heading`) for headings and brand text (`h1`–`h3` get it automatically; the nav logo
  is `CR` / `CosplayResources`, with the first word in `text-primary`). **Work Sans** (`font-sans`) for body. Both are self-hosted variable fonts from the `@fontsource-variable` packages,
  declared in `src/styles/fonts.css` (weights 400 to 700, so heavier requests render at 700); nothing loads from Google.
- **Page title** (`h1` on list pages): always the `PageTitle` component (`components/layout/PageTitle.vue`), never
  hand-styled. It renders `text-4xl font-heading font-extrabold tracking-tight` and colours the second word in
  `text-primary`; in a title with an ampersand the colour starts at the ampersand ("Tips **& Tricks**"). It accepts
  only **one or two words, or three when the middle one is `&`**. Anything longer fails the prop check in development
  and shows in plain text, so write short titles (and short translations). The rule lives in `src/utils/pageTitle.ts`
  and is unit-tested. Subtitle under it: `text-sm text-medium-emphasis`.
- Detail-page title (`h1` in the article card): `text-3xl md:text-4xl font-bold`, above it a kicker:
  `text-xs font-bold tracking-widest text-primary uppercase`.
- Section/card heading: `font-heading font-bold`, `text-xl`–`text-[22px]` for a section card, `text-lg` for a
  sidebar card, `text-base` for a grid-card title.
- Body copy in cards: `text-sm text-medium-emphasis`; markdown content `text-base`; metadata and labels
  `text-xs`. Small-caps style labels: `text-xs font-bold tracking-wider uppercase text-medium-emphasis`.
- Author name and pronouns match each other in size and are smaller than the content title.
- Prefer these utilities over inline `font-size`/`font-family`.

## Shape language

- **Cards: 12px** (`paper`). **Buttons: 8px** (`rounded="lg"`). **Form fields: 8px.** **Popovers: 8px.**
  **Chips, view toggle thumbs, switches, count pills: fully rounded.**
- Inner tiles inside a card (icon tile, related-item row, warning box): `rounded-lg` with `border border-line`.
- Keep the card/button/chip contrast intentional. Don't give buttons pill shape or cards sharp corners.

## Cards

The card is the central surface of the app. Everything content-bearing sits on one.

- Always use `<v-card>`. Its default (`vuetify.ts`) is the **`paper`** utility: `card` background, 1px `line`
  border, 12px radius, `shadow-paper`. Plain `div`s and alerts that need the look use `class="paper"`.
- **Never** add your own `box-shadow`, border color, radius or background to a card by default. The only sanctioned
  deviations are states: `border-error/35!` (favourite), `border-dashed border-warning/55!` + a 6% warning tint (draft; never `opacity`),
  `border-2 border-primary` (selected option card).
- **Padding**: `p-6` for section/detail/sidebar cards (`md:p-8` for the main article card), `p-4` for grid-card
  bodies and the filter panel.
- **Interactive cards** (whole card is the link): `to=` on `v-card`, wrap in a `group relative h-full` div with
  `transition-transform duration-200 hover:-translate-y-1`, and `group-hover:shadow-paper-lifted` on the card.
  List rows hover with `hover:translate-x-1` instead. Always `variant="flat"`.
- **Card footer strip** (grid cards): `border-t border-line bg-on-surface/[0.02] px-4 py-2 text-xs
  text-medium-emphasis` with vote count (green/red), comment count, date, and a `text-primary` "read more →" on the
  right.
- **Cards that hold fields** are automatically warmed toward the page color (`--card-warm`, applied by CSS to any
  `.v-card:has(.v-field--variant-outlined)`; use `bg-(--card-warm)` on a card that holds fields before they render)
  so the lighter fields still read as inputs.

### Card families

| Card | Component | Notes |
|------|-----------|-------|
| Grid item | `StoreGridItem`, `TipGridItem` | Washi tape on top, optional screenshot header (`border-b border-line`), `p-4` body, fact pills, tag chips, footer strip |
| List item | `StoreListItem`, `TipListItem` | Vote/comment rail on the left, then content; `hover:translate-x-1` |
| Article | detail view main card | `p-6 md:p-8`, kicker + `h1`, date row with `border-b border-line/60`, tags, content, vote buttons below a `border-t border-line` |
| Facts/"passport" | `StorePassportCard`, `TipDetailsCard` | Icon tile + title, dashed rule, `dl` of label/value rows, full-width primary button |
| Section | `EditorSection`, `SectionCard` | Icon + `h2` header; `EditorSection` is a `<section>` labelled by its heading, optionally taped |
| Related list | `RelatedItemsCard` | Optional heading, link rows (`rounded-lg border border-line bg-background/40`), optional "view all" footer |
| Contributor | `ContributorCard` | Avatar + "contributed by", link to profile |
| Overview | `OverviewCard` | Editor sidebar summary; required rows show a check/circle |
| Option | `SelectableOptionCard` | Selectable tile, `border-2`, selection mark top right |
| Filter panel | `FilterableResourceLayout` aside | `paper p-4`, dashed footer divider |
| Comments | `CommentSection` | One card, header with icon + count, thread inside |

Extract anything repeated or longer than ~20 lines into a component (see `frontend.instructions.md`).

## Tape and wire (the tactile decorations)

- **`WashiTape`** tapes a card to the page. Render it as a **sibling** of the card inside a `relative` wrapper —
  `v-card` clips its overflow, so tape inside it gets cut off. Give it a stable `seed` (the entity id, or
  `${id}-details` for a second card) so color and angle never change between renders.
  - Narrow parents (grid cards) get one strip top-center; parents ≥650px wide get tape on both top corners.
  - `label` puts a red text strip on it (e.g. "Draft").
  - `show-from="md" | "lg"` hides it below that breakpoint — when columns stack, only the top card is taped.
  - Colors come from the theme (terracotta, olive, kraft, mustard, blue, rose, teal at 40–70% opacity). Don't add
    new ones.
- **Wire** (`wired-card` / `wired-stack`) hangs a card on the card below it with two twisted threads through punched
  holes. Put `wired-stack` on a flex column of cards, `max-md:wired-stack-tail` (and `wired-stack-tail`) when the
  columns stack, and set `[--wire-gap:1.5rem]` when the gap is `gap-6` instead of `gap-8`. The last card gets none.
- Use both on detail pages and editors; don't tape/wire form dialogs, menus or list rows.
- The editor's page structure is utility-driven: `editor-layout` (form stack left, sticky sidebar right from `lg`),
  `editor-main`, `editor-sidebar`, and the phone-only sticky `editor-action-bar`.

## Page layout

- Pages sit in `v-container`. List pages are `v-container fluid`; detail pages are the default width.
- Breadcrumbs first (`AppBreadcrumbs`), then the page header. Detail pages put the breadcrumbs on the left and a
  "back to list" button on the right in one `mb-8` row.
- **List page** (`FilterableResourceLayout`): header with title/subtitle/action → filter panel `paper` on the left
  (`18rem` from `lg`, behind a toggle button below that) → results on the right. Toolbar row: result count, active
  filter chips, then sort select + grid/list toggle (`ViewModeToggle`, hidden below `md`). Primary add action in the
  header; on phones a fixed round `+` button.
- **Detail page**: 12-column grid, main column `md:col-span-8` (article card, then comments), sidebar
  `md:col-span-4` (facts, contributor, related). Gaps are `gap-8` between main cards, `gap-6` in the sidebar. On
  small screens the facts card moves below the article.
- Fixed order inside the article card: kicker + title + actions → date row → tags → (warnings) → dashed rule →
  content → border rule → vote buttons.

## Buttons & chips

- **One button look**, set globally: tonal, 1px `line-strong` border, 8px radius, bold, no shadow, no text
  transform, `size="large"`. Only the `color` varies. Don't pass `variant`, `rounded` or shadow classes on regular
  buttons.
- **The main action is ink-filled, not terracotta**: `<v-btn color="primary">` renders as a solid `on-surface` fill with
  `background`-coloured text (dark button in light mode, light button in dark mode). This is a global rule in
  `tailwind.css`; use `color="primary"` for the single call to action of a view and nothing else. Small, x-small, icon
  and text buttons that ask for `primary` stay quiet (neutral tonal), so only the real CTA stands out.
- Quiet/icon-only buttons: `variant="text"` (border becomes transparent, same corners). Card action rows keep the
  same tonal look.
- Main action = `color="primary"` (ink-filled). Positive/negative votes = `success` / `error`. Neutral = no color.
- Use `size="small"` / `"x-small"` for dense places (card footers, filter panel); `block` for a card's single CTA.
- **Chips** are pill-shaped with a `line-strong` border on a `surface` fill, `hover:border-primary`. A selected/flat
  chip is a primary-tinted fill (`primary/15`) with primary border and `primary-darken-1` text. Tag chips use
  `variant="tonal"`, `size="x-small"` in grid cards, `size="small"` in detail. A chip for a tag with a color is filled
  with it completely (`ColorChip`, black or white text), never a dot or a colored icon.
  Its filter checkbox takes the same color, as outline and when ticked (`color` on the facet option).
  The color is the category's, for tips and stores; a tag without a category stays neutral. A tip chip says
  "Category: Tag" (`TipTagChips`, three on a card), a store chip only the material (`StoreCardMaterials`, five on a card),
  then "+N"; the detail page shows all.
- **Fact pills** (price, shipping, skill level…): small rounded-full `bg-background` pills with
  `text-medium-emphasis`, icon at 13px.

## Forms

- Fields are a plain 8px bordered box with the **label above** (not Material's floating label): resting border is
  darker than card borders to clear 3:1, focus = primary border + 2px inset primary outline, error = error border +
  inset outline, disabled = dashed. Use `variant="outlined"`; never restyle fields per page.
- Selection groups use chips (`StoreOptionChipGroup`) or option cards (`SelectableOptionCard`), tags use
  `TagPicker` (tips: `TipTagPicker`, by name and then category). Markdown fields use `MarkdownEditor`.
- Switches are the flat pill-track toggle from global CSS; don't use Vuetify defaults.
- Fields in a card on a phone are 44px tall, 40px otherwise.

## Overlays & mobile

- Menus, selects and dialogs share the flat paper look: `card` background, 1px `line-strong` border, 8px radius,
  `shadow-paper-lifted`; active row = primary tint with a check on selects.
- On phones, menus and selects become **bottom sheets** (`BottomSheetMenu`, `BottomSheetSelect`,
  `BottomSheetPanel`) with 56px rows. Always use these in place of `v-menu` / `v-select` where a user opens a
  list, so touch behaviour stays consistent.

## Dividers / seams

- **Solid hairline** (`border-line`): separates regions inside a card (header/body, footer strip, related rows).
- **Dashed** marks a deliberate section break: `border-t-2 border-dashed border-line` between a card's header and
  its facts or content; `border-dashed border-line-strong` for filter-panel footers and the top app bar's bottom.
- **Barely-there dashed** between adjacent nav links: `1px dashed` of `line-strong` at 35% — don't make it bolder.

## Texture

A very subtle SVG noise overlay (paper grain) covers the app shell in `App.vue` (50% multiply in light, 30%
overlay in dark). It's applied once, at the shell; don't add grain to individual surfaces.

## Nav layouts must look like one design system

The app has two structurally different nav layouts (rail vs. top bar — see `frontend.instructions.md`) that the
user can switch between at any time. Both use `surface` with a `line` / dashed `line-strong` edge, the same
Fraunces logo (first word in `primary`), neutral link text with a `primary` underline on the current item, and the
same spacing rhythm. Whatever visual treatment you apply to one, apply
identically to the other — never two different designs.

## Motion

- Hover motion is small and quick (`-translate-y-1` on grid cards, `translate-x-1` on list rows,
  150–200ms) and always paired with a border or shadow change.
- Respect `prefers-reduced-motion: reduce` — it is handled globally in `tailwind.css`; don't add transitions or
  animations that bypass it.

## Checklist for new UI

- Uses `v-card` (or `paper`) for every surface; no ad-hoc shadows, radii or hex colors.
- Colors only from theme tokens; works in light and dark.
- Buttons use the default look; the one main action is `color="primary"` (ink-filled). No terracotta fills.
- Page titles use `PageTitle` (one or two words, or "A & B").
- Headings in Fraunces via `h1`–`h3` or `font-heading`; metadata `text-xs text-medium-emphasis`.
- Detail/editor cards are taped (sibling `WashiTape`, stable seed) and wired when stacked.
- Lists and selects use the bottom-sheet components on phones.
- Looks like the stores and tips pages next to it.
