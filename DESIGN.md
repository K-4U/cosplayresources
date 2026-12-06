---
name: CosplayResources
description: A warm craft-workbench interface for a cosplay community. White paper cards taped and wired onto a kraft-cream page, serif titles, deeper-clay accents and one ink-filled call to action.
colors:
  background: "#F5EFE6"
  surface: "#FBF7F0"
  card: "#FFFFFF"
  on-surface: "#2A241E"
  line: "#D9CDBB"
  line-strong: "#C9B996"
  primary: "#A8553A"
  primary-darken-1: "#8F4A33"
  secondary: "#5C6B3C"
  secondary-darken-1: "#4C5A30"
  success: "#5C6B3C"
  error: "#A83B28"
  info: "#4E6E8E"
  warning: "#B8842C"
  badge-admin: "#C2410C"
  badge-moderator: "#6D28D9"
  avatar-1: "#6D28D9"
  avatar-2: "#1D4ED8"
  avatar-3: "#0E7490"
  avatar-4: "#047857"
  avatar-5: "#BE185D"
  avatar-6: "#C2410C"
  background-dark: "#211E1B"
  surface-dark: "#2B2723"
  card-dark: "#302B27"
  on-surface-dark: "#ECE4D8"
  line-dark: "#45403A"
  line-strong-dark: "#5A5349"
  primary-dark: "#D9906E"
  primary-darken-1-dark: "#C27C5B"
  secondary-dark: "#92A66C"
  secondary-darken-1-dark: "#7E9459"
  success-dark: "#92A66C"
  error-dark: "#E8957E"
  info-dark: "#7FA3C2"
  warning-dark: "#D9A94F"
  badge-admin-dark: "#FB923C"
  badge-moderator-dark: "#A78BFA"
  avatar-1-dark: "#7C3AED"
  avatar-2-dark: "#2563EB"
  avatar-3-dark: "#0891B2"
  avatar-4-dark: "#059669"
  avatar-5-dark: "#DB2777"
  avatar-6-dark: "#EA580C"
typography:
  page-title:
    fontFamily: "Fraunces, Iowan Old Style, ui-serif, serif"
    fontSize: 2.25rem
    fontWeight: 800
    lineHeight: 1.111
    letterSpacing: -0.025em
  detail-title:
    fontFamily: "Fraunces, Iowan Old Style, ui-serif, serif"
    fontSize: 2.25rem
    fontWeight: 700
    lineHeight: 1.25
  section-title:
    fontFamily: "Fraunces, Iowan Old Style, ui-serif, serif"
    fontSize: 1.25rem
    fontWeight: 700
    lineHeight: 1.4
  sidebar-title:
    fontFamily: "Fraunces, Iowan Old Style, ui-serif, serif"
    fontSize: 1.125rem
    fontWeight: 700
    lineHeight: 1.556
  card-title:
    fontFamily: "Fraunces, Iowan Old Style, ui-serif, serif"
    fontSize: 1rem
    fontWeight: 700
    lineHeight: 1.25
  body:
    fontFamily: "Work Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: 1rem
    fontWeight: 400
    lineHeight: 1.5
  body-sm:
    fontFamily: "Work Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: 0.875rem
    fontWeight: 400
    lineHeight: 1.43
  caption:
    fontFamily: "Work Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: 0.75rem
    fontWeight: 400
    lineHeight: 1.33
  label-caps:
    fontFamily: "Work Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: 0.75rem
    fontWeight: 700
    lineHeight: 1.33
    letterSpacing: 0.05em
  kicker:
    fontFamily: "Work Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: 0.75rem
    fontWeight: 700
    lineHeight: 1.33
    letterSpacing: 0.1em
  button:
    fontFamily: "Work Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: 1rem
    fontWeight: 700
    lineHeight: 1.25
rounded:
  card: 12px
  button: 8px
  field: 8px
  popover: 8px
  menu-item: 6px
  pill: 9999px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
components:
  card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.card}"
    padding: 24px
  card-grid-body:
    backgroundColor: "{colors.card}"
    textColor: "{colors.on-surface}"
    padding: 16px
  button-primary:
    backgroundColor: "{colors.on-surface}"
    textColor: "{colors.background}"
    typography: "{typography.button}"
    rounded: "{rounded.button}"
    height: 44px
  button-tonal:
    textColor: "{colors.on-surface}"
    typography: "{typography.button}"
    rounded: "{rounded.button}"
    height: 44px
  chip:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.pill}"
    height: 32px
  chip-selected:
    textColor: "{colors.primary-darken-1}"
    rounded: "{rounded.pill}"
    height: 32px
  field:
    textColor: "{colors.on-surface}"
    rounded: "{rounded.field}"
    height: 40px
  nav:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    height: 64px
  link:
    textColor: "{colors.primary}"
---

# Design System: CosplayResources

## Overview

**Creative North Star: "The Craft Workbench"**

CosplayResources is a community site where cosplayers share stores, tips, featured builds and profiles. The interface
reads like a cutting table in a workshop: a kraft-cream page, white paper cards hung on it with strips of washi tape,
and the cards of one column threaded to each other with little twisted wires. Titles are set in a warm serif, body
text in a friendly sans, and everything is quiet enough that the content (photos, shop names, step-by-step advice)
stays in front.

The page is calm and tactile. Surfaces are flat paper: white, softly rounded, outlined with a hairline and lifted
by a faint shadow. Dashed lines act as stitching between sections. Terracotta is a text and accent colour (logo,
links, accent words, icons, the underline of the current page); the one call to action on a screen is an ink-dark
button. Light mode is cream and ink; dark mode keeps the same character in charcoal, with the cards one step lighter
than the page.

**Key Characteristics:**
- White paper cards (12px corners, 1px border, soft shadow) on a kraft-cream page.
- Washi tape and twisted wire hang cards on the page and on each other.
- Fraunces serif titles over Work Sans body text.
- Deeper-clay terracotta for text and accents; olive as the supporting colour; muted earth tones for status.
- One ink-filled main button per view; every other button is a bordered, tonal 8px button.
- Dashed seams separate sections; a very faint paper grain covers the page.
- Light and dark modes share one palette family and flip through the same tokens.

## Colors

The palette is cream, ink, clay and olive. Every colour is a Vuetify theme token mirrored as a Tailwind colour
(`bg-primary`, `text-on-surface`, `border-line`, `bg-card`), so each one flips between light and dark on its own.
The frontmatter lists the light value under the token name and the dark value under the same name with a `-dark`
suffix. Components take colours by name from the theme.

### Primary
- **Deeper Clay** (`primary`, #A8553A light, #D9906E dark): the terracotta of the system. It colours the first word of
  the logo, the accent half of a page title, links, the kicker above a detail title, section icons, the underline
  of the current navigation item, the focus ring, selected chips, switch tracks and washi tape. On cream and white
  it reads at 4.9:1 and 5.2:1, so it holds up as small text.
- **Clay Shadow** (`primary-darken-1`, #8F4A33 light, #C27C5B dark): the text colour on a clay-tinted fill, used by
  the selected chip.

### Secondary
- **Olive** (`secondary`, #5C6B3C light, #92A66C dark): the supporting accent, used for the second letter of the
  compact logo and for olive washi tape.
- **Deep Olive** (`secondary-darken-1`, #4C5A30 light, #7E9459 dark): the darker step for olive text and states.

### Tertiary (status)
- **Moss** (`success`, #5C6B3C light, #92A66C dark): positive votes, "worked for me", completed checks. It shares
  its value with Olive.
- **Brick** (`error`, #A83B28 light, #E8957E dark): negative votes, favourite hearts, destructive actions, missing
  required fields.
- **Ochre** (`warning`, #B8842C light, #D9A94F dark): drafts, safety warnings and the admin link.
- **Slate Blue** (`info`, #4E6E8E light, #7FA3C2 dark): informational notes and blue washi tape.

### Neutral
- **Kraft Cream** (`background`, #F5EFE6 light, #211E1B dark): the page.
- **Raised Kraft** (`surface`, #FBF7F0 light, #2B2723 dark): the app bar, navigation drawer, chips and other chrome.
- **Paper White** (`card`, #FFFFFF light, #302B27 dark): every card, popover and menu. The dark card is one step
  lighter than the dark surface, so it stands off the page.
- **Ink** (`on-surface`, #2A241E light, #ECE4D8 dark): body text, and the fill of the main button.
- **Kraft Line** (`line`, #D9CDBB light, #45403A dark): card borders, dividers, list-row borders.
- **Seam Tan** (`line-strong`, #C9B996 light, #5A5349 dark): button, chip, popover and seam borders.
- **Admin and Moderator badge** (`badge-admin`, `badge-moderator`): the icon badge on the avatar, one hue each, a darker light
  value and a lighter dark value. Group pills are neutral and carry no colour.
- **Avatar fallback** (`avatar-1` to `avatar-6`): background of the initials avatar, picked by hashing the username.
  Deep in light, brighter in dark; the white initials stay readable on all six.
- Text has three emphasis levels built on Ink: high (87%), medium (70%, for metadata and secondary copy) and
  disabled (38%).
- Soft tints come from a theme colour at low opacity (for example clay at 6% behind an empty screenshot, ochre at 6%
  behind a draft card, clay at 15% behind a selected chip).

### Named Rules
**The Ink Button Rule.** The main action of a screen is filled with Ink and set in the page colour. Terracotta
carries text and accents; it never fills a button.

**The Token Rule.** Colours always come from the theme: `color="primary"`, `text-medium-emphasis`, `border-line`.
A hex value in a component is a gap in the theme.

## Typography

**Display Font:** Fraunces (with Iowan Old Style, ui-serif, serif)
**Body Font:** Work Sans (with ui-sans-serif, system-ui, sans-serif)

**Character:** Fraunces brings a warm, bookish voice to titles and brand text, and Work Sans keeps controls and
reading text plain and legible. Headings `h1` to `h3` take Fraunces automatically; everything else is Work Sans.
Both are self-hosted variable fonts from the `@fontsource-variable` packages (`src/styles/fonts.css`), served from the
app's own host: Fraunces at weights 400 to 700 with its optical-size axis plus an italic at 500, Work Sans at 400 to
700. A request for a heavier weight renders at 700.

### Hierarchy
- **Page title** (Fraunces, heaviest loaded weight, 2.25rem, line-height 1.11, letter-spacing -0.025em): the top of
  a list page, always rendered by the `PageTitle` component.
- **Detail title** (Fraunces 700, 1.875rem on phones and 2.25rem from the md breakpoint, line-height 1.25): the name
  of a store or tip in its article card, with a kicker above it.
- **Section title** (Fraunces 700, 1.25rem to 1.375rem, line-height 1.4): the heading of an editor section, the
  comments card and similar section cards, always beside a clay icon.
- **Sidebar title** (Fraunces 700, 1.125rem): headings of sidebar cards such as "Stores for these materials".
- **Card title** (Fraunces 700, 1rem, line-height 1.25): the name inside a grid or list card.
- **Body** (Work Sans 400, 1rem, line-height 1.5): article and markdown content.
- **Body small** (Work Sans 400, 0.875rem, line-height 1.43): copy on cards, usually at medium emphasis.
- **Caption** (Work Sans 400, 0.75rem, line-height 1.33): metadata such as dates, counts, fact labels and hints.
- **Label caps** (Work Sans 700, 0.75rem, letter-spacing 0.05em, uppercase): small group labels such as "Materials".
- **Kicker** (Work Sans 700, 0.75rem, letter-spacing 0.1em, uppercase, Deeper Clay): the single word above a detail
  title.
- **Button** (Work Sans 700, 1rem, sentence case).

Author name and pronouns share one size and stay smaller than the content title they sit under.

### Named Rules
**The Two-Word Title Rule.** A page title is one or two words, or two words joined by an ampersand ("Tips &
Tricks"). The second word, or the ampersand and the word after it, takes the accent colour. The `PageTitle`
component enforces this.

## Layout

Pages sit in a Vuetify container. List pages use the fluid container; detail pages use the standard width. A page
opens with breadcrumbs. List pages follow with a header row: the page title and a one-line subtitle on the left, the
add action on the right, a hairline below. Detail pages put the breadcrumbs on the left and a "back to the list"
button on the right.

Spacing runs on a 4px rhythm: 8px between small neighbours, 16px inside dense cards, 24px inside section, detail and
sidebar cards, 32px inside the article card from the md breakpoint. Columns and stacked cards are 32px apart; the
sidebar stack is 24px apart.

- **List page:** an 18rem filter panel on the left and the results on the right from the 1280px breakpoint; below it
  the panel sits behind a "Filter" button. Over the results sit the count, the active filter chips, a sort select
  and the grid/list toggle (hidden below 960px).
- **Detail page:** a 12-column grid. The article card and the comments take 8 columns; the sidebar takes 4 from the
  960px breakpoint. Below that everything stacks and the facts card follows the article.
- **Editors:** the form is a stack of wired section cards with a 20rem sticky sidebar (overview and save) from the
  1280px breakpoint. On phones and tablets a floating action bar sticks to the bottom of the screen.
- **Navigation:** a 64px top app bar with the logo, horizontal icon-and-label links and the theme toggle and user
  menu, or a collapsible rail on the left, chosen in preferences. Below 1145px the navigation is a hamburger with an
  overlay drawer, and below 600px the logo shortens to "CR".
- **Breakpoints:** Tailwind utilities switch at 600, 960, 1280, 1920 and 2560px. Vuetify's display helpers switch at
  600, 840, 1145, 1545 and 2138px.
- **Fields on phones** are 44px tall and menus and selects open as bottom sheets with 56px rows.

## Elevation & Depth

Depth comes from a hairline border plus one soft paper shadow. A card rests on a 1px Kraft Line border and a very
light, wide shadow; it never reads as floating. In dark mode that shadow is barely visible, and the separation comes
from the border and from the card being one step lighter than the page.

### Shadow Vocabulary
- **Paper** (`box-shadow: 0 2px 8px -1px rgb(42 36 30 / 0.06), 0 1px 3px -1px rgb(42 36 30 / 0.03)`): every card at rest.
- **Paper lifted** (`box-shadow: 0 4px 14px -2px rgb(42 36 30 / 0.08), 0 2px 4px -1px rgb(42 36 30 / 0.04)`): a grid
  card on hover and every open popover, select list and menu.

Overlays (menus, selects and dialogs) are paper too: white, 1px Seam Tan border, 8px corners, paper-lifted shadow.

A paper-grain noise (a faint fractal-noise tile, 50% opacity multiplied in light mode, 30% overlay in dark mode)
covers the whole app once, at the shell.

### Named Rules
**The One Paper Rule.** Every content surface is a card with the same border, radius and shadow. A card gets a new
look only to signal a state: a clay-tinted border for a favourite, a dashed ochre border and faint ochre tint for a
draft, a 2px clay border for a selected option.

## Shapes

The form language is soft paper against round controls.

- **Cards** have 12px corners and a 1px border.
- **Buttons, fields, popovers and inner tiles** (the icon tile, related-item rows, the safety box) have 8px corners
  (`rounded-lg`); items inside menus have 6px.
- **Chips, fact pills, tag chips, switches, the theme toggle and avatars** are fully round.
- **Washi tape** is a straight 20px strip with a thin top and bottom edge, rotated a few degrees; on wide cards two
  strips sit across the top corners at 45 degrees.
- **Dashed lines** (2px between a card's header and its facts, 1px dashed at the app bar's foot and in the filter
  panel's footer) read as stitching.

## Components

### Buttons
- **Shape:** 8px corners, 44px tall (`size="large"`), Work Sans 700, sentence case, no shadow.
- **Default (tonal):** a faint tint of the button's colour behind text in that colour, with a 1px Seam Tan border.
  Neutral buttons use Ink; success and error buttons use Moss and Brick.
- **Main action:** `color="primary"` fills the button with Ink and sets the label in the page colour (a dark button
  in light mode, a light one in dark mode). One per view: "Add store", "Sign in", "Save".
- **Small, extra-small, icon and text buttons** that ask for primary stay neutral and quiet. Icon and text buttons
  have no fill and a transparent border.
- **Card action rows** keep the same tonal button.
- **Hover and focus:** the tint deepens on hover; every interactive element shows a 2px Deeper Clay outline
  with a 2px offset on keyboard focus.

### Chips and fact pills
- **Chip:** fully round, 32px tall, Raised Kraft fill, 1px Seam Tan border, Ink text; the border turns Deeper Clay on
  hover (150ms).
- **Selected chip:** a 15% clay fill, a clay border at 50% and Clay Shadow text.
- **Tag chips** on cards are tonal and extra small; on detail pages they are small.
- **Fact pills** (price, shipping time, skill level) are small round pills on the page colour with medium-emphasis
  text and a 13px icon.

### Cards / Containers
- **Corner style:** 12px. **Background:** Paper White. **Border:** 1px Kraft Line. **Shadow:** Paper.
- **Padding:** 24px for section, detail and sidebar cards (32px for the article card from md), 16px for grid-card
  bodies and the filter panel.
- **Grid card:** taped at the top centre, an optional screenshot header with a hairline below, a 16px body (title,
  fact pills, three lines of description, tag chips) and a footer strip (hairline above, a 2% ink tint, 12px text)
  holding the vote count in Moss or Brick, the comment count, the date and a clay "read more" with an arrow. The
  whole card is the link and rises 4px on hover in 200ms.
- **List row:** a vote-and-comment rail on the left, an optional screenshot, then the content; it slides 4px right
  on hover.
- **Article card:** a Deeper Clay kicker, the detail title, a date row with a hairline below, tags, an optional
  ochre safety box, a dashed rule, the markdown content and the vote buttons under a hairline.
- **Facts card ("passport"):** a 48px icon tile (8px corners, hairline border, page-colour fill) beside a card title,
  a dashed rule, then rows of a muted label on the left and a bold value on the right in 12px text, and a full-width
  main button.
- **Related list:** a heading with a clay icon and rows of 8px-cornered links with a hairline border and a faint page
  tint; the title turns clay on hover.
- **Section card:** a clay icon and a Fraunces heading, then the content; optionally taped.
- **Contributor card:** a 48px avatar, "Contributed by" and a clay link to the profile under a hairline.

### Washi tape and wire
- **Washi tape** tapes a card to the page. It sits next to the card in a relatively positioned wrapper, never
  inside it, because the card clips its overflow. A stable seed (the item id) fixes the colour and angle, so a card
  keeps the same tape on every render. The strips are semi-transparent: clay, olive, kraft, ochre and slate come
  from the theme (40% to 70% opacity), alongside a soft rose and a soft teal. Narrow cards get one strip at the top centre, cards 650px or wider get tape on both
  top corners, and a short red label strip (for example "Draft") can sit on top. Below a chosen breakpoint only the
  top card of a stack stays taped.
- **Wire** hangs a card on the one below it with two twisted threads running from the bottom corners through punched
  holes to the top corners of the next card. A stack of cards in a column is wired together and the last card gets
  none; a column that stacks under another on small screens also wires its last card to it.

### Inputs / Fields
- **Style:** an 8px box with a 1px border darker than card borders (Seam Tan blended with Ink), a lighter fill than
  the card it sits on, 40px tall (44px on phones), with the label above the box in 13px semibold.
- **Card behind fields:** a card that holds fields is warmed toward the page colour, so the lighter fields read as
  inputs.
- **Focus:** a Deeper Clay border with a 2px inset Deeper Clay outline.
- **Error:** a Brick border with a 2px inset Brick outline, and the message below. **Disabled:** a dashed border on a faint
  ink tint.
- **Switch:** a 36px by 20px pill with a thin border; the thumb slides 16px and the track fills Deeper Clay when on.
- **Select lists and menus:** 4px padding, 36px rows with 6px corners and 14px text; the active row has a clay tint,
  clay text and a check mark on selects.

### Navigation
- **App bar:** Raised Kraft, 64px, with a 2px dashed Seam Tan line at its foot. The logo is Fraunces: the first word in
  Deeper Clay at black weight, the rest in Ink ("CR" in clay then olive on phones).
- **Links:** icon and label in Work Sans 600 and Ink, separated by a faint dashed line (1px, Seam Tan at 35%). The
  current page has a 3px Deeper Clay underline; hover turns the text clay (150ms). The admin link is Ochre.
- **Rail:** the same Raised Kraft with a Kraft Line border on its right edge; items are icons with labels, collapsing
  to icon-only squares.
- **Theme toggle:** a round-ended pill with a sun and a moon; a round thumb slides over the current one.
- **Both layouts** use the same colours, logo, link treatment and spacing.

### Page title
- A Fraunces `h1` with the second word, or the ampersand and the word after it, in Deeper Clay. Sits above a
  medium-emphasis subtitle (14px, 650px maximum width) with a hairline below the header.

### Bottom sheets
- On phones, menus and selects open as sheets rising from the bottom: a paper card with a dashed Seam Tan line under
  its title row, a close button, and rows 56px tall; the content scrolls inside 70% of the screen height.

### Comments card
- A single card: a 28px clay comment icon beside a Fraunces heading with the count (22px, bold), a hairline below, then
  the editor. The editor is an 8px bordered box; for signed-out visitors it is a read-only look-alike whose footer
  row carries the sign-in link and a disabled post button.

## Do's and Don'ts

### Do:
- **Do** build every content surface as a card (`v-card`), and let its border, radius and shadow come from the theme.
- **Do** take every colour from the theme by name so light and dark mode both work.
- **Do** use `color="primary"` for the single main action of a view, and leave other buttons tonal.
- **Do** colour text, links, accent words and icons with Deeper Clay, and use Clay Shadow for text on a clay tint.
- **Do** dim secondary text with the medium-emphasis level.
- **Do** write page titles of one or two words, or "A & B", through `PageTitle`.
- **Do** place washi tape next to a card in a wrapper, with a stable seed, and wire the cards of a stacked column
  together.
- **Do** give icon-only buttons an `aria-label` and keep the 2px Deeper Clay focus outline visible.
- **Do** open menus and selects as bottom sheets on phones.
- **Do** keep both navigation layouts visually identical apart from their arrangement.
- **Do** let motion respect `prefers-reduced-motion`; animations and transitions collapse to near zero when reduced
  motion is requested.

### Don't:
- **Don't** hardcode hex values in components; add or change a colour in the theme.
- **Don't** put washi tape inside the card it holds.
- **Don't** set a page title longer than two words (three with an ampersand).
- **Don't** give a button a custom radius, shadow or variant; the global button look covers every case.
