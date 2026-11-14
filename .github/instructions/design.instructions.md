---
applyTo: "frontend/**"
---

# Design System — "Kraft" (Warm Atelier / Workbench) Theme

The app lives in `frontend/`; paths below are relative to it.

This describes the visual design language: what it looks like and how/where to use it. For component architecture,
a11y patterns, and other non-visual frontend conventions, see `frontend.instructions.md`.

## What it is

A craft-and-materials aesthetic — kraft paper, stitched seams, tape — nicknamed the **"kraft" theme** internally
(see `kraft-nav`/`kraft-app-bar`/`kraft-topnav` class names in `src/App.vue`). It fully **replaced** an earlier
glassmorphism/gradient-blob system. Never reintroduce blur/backdrop-filter/translucent "glass" effects, drop shadows
on cards, or gradient blobs — the whole point of this theme is flat, tactile, paper-like surfaces with hard edges
and dashed "stitch" seams instead.

## Where the theme lives

- **Color palette** (light + dark) is defined once as the Vuetify theme in `src/plugins/vuetify.ts`.
- The same palette is **mirrored** as CSS custom properties (`--color-*`) in `src/style.css` for any raw DOM/CSS
  that sits outside Vuetify's component theming (e.g. `md-editor-v3`, custom nav classes). **Keep both in sync** —
  if you change a color in one place, change it in the other.
- Vuetify 4's typography utility classes (`text-display-*`, `text-headline-*`, `text-title-*`, `text-body-*`,
  `text-label-*`) read their font-family from `--v-font-heading` / `--v-font-body` (also wired in `style.css`).
  Always prefer these utility classes over ad-hoc `font-size`/`font-family` inline styles.

## Palette

| Token                 | Light           | Dark            | Use                              |
|-----------------------|-----------------|-----------------|-----------------------------------|
| `background`/surface  | `#F5EFE6` cream | `#211E1B` ink   | Page background                  |
| `surface-raised`      | `#FBF7F0`       | `#2B2723`       | Cards, raised surfaces            |
| `primary` (terracotta)| `#B5502F`       | `#E08655`       | Primary actions, accents          |
| `secondary` (olive)   | `#5C6B3C`       | `#92A66C`       | Secondary actions                 |
| `ink` (text)          | `#2A241E`       | `#ECE4D8`       | Body text                         |
| `ink-muted`           | `#6B5F52`       | `#B3A692`       | Secondary/metadata text           |
| `border` / `border-strong` | `#D9CDBB` / `#C9B996` | `#45403A` / `#5A5349` | Card/divider borders |

Colors must always flip automatically via `.v-theme--dark` — never hardcode a light-only or dark-only color value
in a component; reference the theme colors or the `--color-*` tokens instead.

## Typography

- `--font-display` (Fraunces, a serif) is used for headings (`h1`–`h3` get it automatically) and "brand" text like
  the nav logo (`CR` / `CosplayResources`).
- `--font-body` (Work Sans) is the default body font.
- Metadata/attribution text (author name, pronouns, timestamps) should read as visually equal, secondary text —
  don't let a name render larger than surrounding metadata just because it sits in a heading-like slot. Author name
  and pronouns should match each other in size; both should be smaller than the content title.

## Shape language

The theme deliberately contrasts **sharp cards** with **pill controls**:

- Cards/sheets default to **sharp corners** (`--radius-sharp: 2px`) — `VCard`/`VSheet` Vuetify defaults are
  `rounded: '0'`.
- Buttons and chips default to **fully rounded/pill** shape (`--radius-pill`) — `VBtn` Vuetify default is
  `rounded: 'xl'`.
- Keep this contrast intentional — don't round off cards or square off buttons/chips.

## Cards

Structural cards use the `.tactile-card` class: `surface-raised` background, `1px solid` border (`--color-border`),
sharp corners, **no box-shadow**. All `v-card` instances have `box-shadow: none` globally — depth comes from the
border, not elevation.

## Buttons & chips

- Tonal/outlined buttons show a visible `1px solid` border (`--color-border-strong`), no shadow.
- Chips (`v-chip--variant-tonal`/`flat`) are pill-shaped with a visible border; selected/active chips get a filled
  accent background + border instead of a shadow or scale effect.

## Dividers / seams

- `.stitch-divider` — a `2px dashed` rule using `--color-border-strong` — is the standard **visible** section
  break (e.g. between settings sections).
- For a much **lighter, barely-there** separation between adjacent items in a tight row (e.g. between top-nav
  links), use a thin, low-opacity dashed rule instead of the bolder stitch-divider:
  `1px dashed color-mix(in srgb, var(--color-border-strong) 35%, transparent)`. This is intentionally subtle — do
  not increase its opacity or weight without a specific reason to make it more prominent.

## Texture

`.paper-grain` applies a very subtle CSS-only noise overlay (opacity 0.5 light / 0.3 dark, multiply/overlay blend)
for large surface areas that want a tactile "paper" feel. Use sparingly — it's a background texture accent, not a
default for every surface.

## Nav layouts must look like one design system

The app has two structurally different nav layouts (rail vs. top bar — see `frontend.instructions.md` for the
architecture) that the user can switch between at any time. Whatever visual treatment you apply to one (colors,
fonts, divider style, spacing rhythm) must be applied identically to the other — they should look like the same
"kraft" theme, just laid out differently, never like two different designs.

## Motion

Respect `prefers-reduced-motion: reduce` globally (already wired in `style.css`) — don't add custom transitions or
animations that bypass this.
