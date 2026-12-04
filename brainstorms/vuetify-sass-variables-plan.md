# Plan: restyle Vuetify at the source with Sass variables

Do this in its own branch (suggested: `chore/vuetify-sass-theme`), not in `feat/winkels-redesign`.

## Goal

Stop fighting Vuetify's Material defaults with Tailwind `!` overrides. Move the "Kraft" look (borders, radii,
shadows, weights) into Vuetify's own Sass variables, so components are *born* with our look. Keep a few
sane defaults; do not replace Vuetify.

Measured today (installed Vuetify 4.3.4, Tailwind 4.3):
- ~38 Tailwind `!` modifiers in templates and component defaults (one single `VChip` default carries 9).
- 63 `!important` in CSS, but 51 are `src/styles/md-editor.css` (third-party editor, not Vuetify) and 9 are
  `tailwind.css`. So the Vuetify-related fight is the ~38 template `!`s plus `src/plugins/vuetify.ts` defaults.
- Files that reach into Vuetify via `.v-*` selectors: `App.vue`, `plugins/vuetify.ts`, `styles/tailwind.css`,
  `ViewModeToggle.vue`, `AppToastQueue.vue`, the three dashboard cards, `forgot-password.vue`,
  `TipEditorCard.vue`, `MaterialMappingRow.vue`, `FeaturedCarousel.vue`, `FeaturedDots.vue`.

## How it works (verified in node_modules)

- `vite.config.ts` already has `vuetify({autoImport: true, styles: {configFile: 'src/styles/settings.scss'}})`.
- `src/styles/settings.scss` currently only sets `$color-pack: false` and `$utilities: false`.
- `vuetify/_settings.scss` forwards the global variables AND `./dist/component-variables`, so both of these work
  in the same `@use 'vuetify/settings' with (...)` block:
  - global: `$border-radius-root`, `$border-width-root`, `$border-color-root`, `$border-style-root`, `$rounded`,
    `$body-font-family`, `$typography`, `$transition-duration-root`, ...
  - per component: `$button-*`, `$card-*`, `$chip-*`, `$field-*`, `$alert-*`, `$list-*`, `$dialog-*`,
    `$menu-*`, `$select-*`, `$tooltip-*`, `$stepper-*`, `$divider-*`, `$avatar-*`, `$badge-*`, `$sheet-*`.
- Values may reference theme CSS variables (`rgb(var(--v-theme-line-strong))`, `rgb(var(--v-theme-card))`), so
  dark mode still flips with the theme. Our custom theme colors (`line`, `line-strong`, `card`) already exist.
- Sass is compile-time: restart the dev server after every change to `settings.scss`.
- Names above were read from Vuetify 4.3.4 (`lib/components/*/_variables.scss`). Re-check after a Vuetify upgrade.

## What moves where

| Today (override) | Becomes (Sass variable) |
|---|---|
| `VBtn` class `shadow-none` | `$button-elevation: ('default': 0, 'hover': 0, 'active': 0)` |
| `VBtn` class `border border-line-strong` | `$button-border-width: 1px`, `$button-border-color: rgb(var(--v-theme-line-strong))` |
| `VBtn` `font-bold` | `$button-font-weight: 700` (or override `$typography` `label-large`) |
| `VBtn` `normal-case` | already `$button-text-transform: none` by default; drop the class |
| `VBtn` `rounded: 'lg'` | `$button-border-radius: 8px` (keep size/variant defaults as props) |
| `VCard` `paper` (border, 12px radius, bg, shadow) | `$card-border-width: 1px`, `$card-border-color`, `$card-border-radius: 12px`, `$card-background: rgb(var(--v-theme-card))`, `$card-elevation: 0` (the soft shadow stays a CSS var) |
| `VCardTitle` `hyphens-manual` | `$card-title-hyphens: manual` |
| `VCardActions` default (tonal, not slim) | stays a JS default (it is a prop, not a style fight) |
| `VChip` 9 `!` classes (pill, border, bg, text, no shadow) | `$chip-border-width: 1px`, `$chip-border-color`, `$chip-background`, `$chip-color`, `$chip-elevation: 0` (pill radius is already the default) |
| Outlined fields, 8px/12px radii | `$field-border-radius`, `$field-border-width`, `$field-outline-opacity`, `$field-focused-border-width` |
| Menus, dialogs, selects | `$menu-content-border-radius`, `$dialog-border-radius`, `$dialog-elevation: 0`, `$select-content-border-radius` |
| Alerts (29 uses) | `$alert-border-radius`, `$alert-elevation: 0` |
| Dividers (27 uses) | `$divider-border-style` (dashed vs solid decision needed) |
| Tooltips | `$tooltip-border-radius`, background/text colors |
| Global radius/border | `$border-radius-root`, `$border-width-root`, `$border-color-root` |

Stays as CSS (Sass variables can't express it): variant-specific colors (tonal/flat tints per theme color),
hover border turning primary, selected/active states, the `paper` soft shadow, the washi tape / wires utilities.
App-level state classes such as `border-error/35!` on a favourite card are *not* overrides of Vuetify; judge each
`!` on its own and keep the ones that express a real app state.

## Steps

0. **Baseline.** Screenshot the main screens (home, tips list/detail/edit, stores list/detail, profile, admin, auth,
   wizard) in light and dark and in both nav layouts. This is what "no visual change" is measured against.
1. **Global tokens.** `$border-radius-root`, `$border-width-root`, `$border-color-root`, `$rounded` map, transition
   duration. Check what moves.
2. **Buttons.** All `$button-*` above. Verify the `variant="text"` border (currently
   `[&.v-btn--variant-text]:border-transparent`); if Sass cannot do that, keep this single rule in `tailwind.css`.
3. **Cards** (`$card-*`), then delete the `paper` class from the `VCard` default if nothing else needs it.
4. **Chips.** Move the 9 `!` into `$chip-*`; keep only the flat-variant tint and hover rule as CSS.
5. **Fields** (`$field-*`), then selects/menus/dialogs/tooltips/alerts/lists/dividers/stepper one by one.
6. **Clean up.** Delete the class strings from `src/plugins/vuetify.ts` defaults (keep prop defaults such as
   `size`, `variant`), delete template `!` that are now redundant, drop the `.v-*` selector hacks that became
   variables.
7. **Verify.** Compare against the step 0 screenshots, run `just check`, run the e2e mock suite
   (`npm run test:e2e:mock`), test dark mode, both nav layouts and a phone width.

## Done when

- `src/plugins/vuetify.ts` defaults hold props only (no long Tailwind class strings).
- Template `!` modifiers are under ~10 and each one is an app state, not a Vuetify override.
- Screens look the same as the baseline.

## Risks

- Variable names can change between Vuetify versions; pin the check to the installed version.
- Changing a global radius or border width affects every component at once; do it first, look at everything.
- Some components do not expose every knob; accept a small CSS leftover instead of a hack.

## About Reka UI (for later, not part of this branch)

From the Reka UI docs: headless/unstyled primitives, Vue 3.5.22+, "40+ components", v2.12. It has Dialog, Dropdown
Menu, Popover, Select, Combobox, Autocomplete (Alpha), Switch, Checkbox, Radio Group, Tabs, Stepper, Tooltip,
Progress, Toast (unstyled), Tags Input, Pagination, Avatar, Separator, Toggle, Slider, Rating (Alpha), Form/Field (Alpha).
It provides NO styled buttons, cards, chips, text fields, alerts, icons, layout grid or skeleton loaders. A move to
Reka would cover Vuetify's behaviour widgets but you would still build the styled layer yourself. The docs do not
state Tailwind 4 support. Revisit after the Sass pass.
