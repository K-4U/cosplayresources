import 'vuetify/styles'
import {createVuetify} from 'vuetify'
import {createVueI18nAdapter} from 'vuetify/locale/adapters/vue-i18n'
import {useI18n} from 'vue-i18n'
import i18n from './i18n'
import {markRaw} from 'vue'
import {Icon} from '@iconify/vue'

const myCustomLightTheme = {
  dark: false,
  colors: {
    background: '#F5EFE6', // Kraft cream
    surface: '#FBF7F0', // Raised kraft
    card: '#FFFFFF', // Cards
    'on-background': '#2A241E', // Ink
    'on-surface': '#2A241E',
    line: '#D9CDBB', // Card and divider borders
    'line-strong': '#C9B996', // Button, chip and seam borders
    primary: '#A8553A', // Deeper clay: text, links, accents and focus. The main button is ink, not terracotta
    'primary-darken-1': '#8F4A33', // Text on a primary tint (selected chip)
    secondary: '#5C6B3C', // Olive
    'secondary-darken-1': '#4C5A30',
    error: '#A83B28',
    info: '#4E6E8E',
    success: '#5C6B3C',
    warning: '#B8842C',
  },
}

const myCustomDarkTheme = {
  dark: true,
  colors: {
    background: '#211E1B', // Ink charcoal
    surface: '#2B2723', // Raised charcoal
    card: '#302B27', // One step above the surface, so cards stand off the page
    'on-background': '#ECE4D8',
    'on-surface': '#ECE4D8',
    line: '#45403A',
    'line-strong': '#5A5349',
    primary: '#D9906E', // Deeper clay (light)
    'primary-darken-1': '#C27C5B',
    secondary: '#92A66C', // Olive (light)
    'secondary-darken-1': '#7E9459',
    error: '#E8957E',
    info: '#7FA3C2',
    success: '#92A66C',
    warning: '#D9A94F',
  },
}

export default createVuetify({
    locale: {adapter: createVueI18nAdapter({i18n, useI18n})},
    defaults: {
        // Looks live here as Tailwind classes (Tailwind's layer sits above Vuetify's components).
        VBtn: {
            // The one button look: tonal with a border, 8px corners, bold, no shadow. Only the color varies.
            // Icon-only and quiet inline actions opt out of fill and border with variant="text" (same corners).
            class: 'normal-case font-bold shadow-none border border-line-strong [&.v-btn--variant-text]:border-transparent',
            rounded: 'lg',
            size: 'large',
            variant: 'tonal',
        },
        VBtnToggle: {
            VBtn: {
                rounded: 'lg',
                size: 'default',
            },
        },
        VCard: {
            class: 'paper',
            elevation: 0,
        },
        VCardActions: {
            // Vuetify makes every button in a card's action row a slim text button; keep the one button look.
            VBtn: {
                slim: false,
                variant: 'tonal',
            },
        },
        VCardTitle: {
            // Vuetify hyphenates card titles ("aanbren-gen"); wrap between words instead.
            class: 'hyphens-manual',
        },
        VChip: {
            class: 'rounded-full! border! border-line-strong! bg-surface! text-on-surface! shadow-none transition-colors hover:border-primary! [&.v-chip--variant-flat]:bg-primary/15! [&.v-chip--variant-flat]:border-primary/50! [&.v-chip--variant-flat]:text-primary-darken-1!',
        },
        VSheet: {
            rounded: '0',
        },
    },
  theme: {
    defaultTheme: 'light',
    utilities: false, // Tailwind provides bg-primary, text-error, ...
    themes: {
      light: myCustomLightTheme,
      dark: myCustomDarkTheme,
    },
  },
  icons: {
      defaultSet: 'custom',
      aliases: {
          collapse: 'mdi:chevron-up',
          complete: 'mdi:check',
          cancel: 'mdi:close-circle',
          close: 'mdi:close',
          delete: 'mdi:close-circle',
          clear: 'mdi:close-circle',
          success: 'mdi:check-circle',
          info: 'mdi:information',
          warning: 'mdi:alert-circle',
          error: 'mdi:close-circle',
          prev: 'mdi:chevron-left',
          next: 'mdi:chevron-right',
          checkboxOn: 'mdi:checkbox-marked',
          checkboxOff: 'mdi:checkbox-blank-outline',
          checkboxIndeterminate: 'mdi:minus-box',
          delimiter: 'mdi:circle',
          sortAsc: 'mdi:arrow-up',
          sortDesc: 'mdi:arrow-down',
          loading: 'mdi:cached',
          first: 'mdi:page-first',
          last: 'mdi:page-last',
          unfold: 'mdi:unfold-more-horizontal',
          file: 'mdi:paperclip',
          plus: 'mdi:plus',
          minus: 'mdi:minus',
          calendar: 'mdi:calendar',
          treeviewCollapse: 'mdi:menu-down',
          treeviewExpand: 'mdi:menu-right',
          eyeDropper: 'mdi:eyedropper',
          edit: 'mdi:pencil',
          ratingEmpty: 'mdi:star-outline',
          ratingFull: 'mdi:star',
          ratingHalf: 'mdi:star-half-full',
          subgroup: 'mdi:menu-down',
          dropdown: 'mdi:menu-down',
          radioOn: 'mdi:radiobox-marked',
          radioOff: 'mdi:radiobox-blank',
          input: 'mdi:checkbox-blank-circle',
          play: 'mdi:play',
          pause: 'mdi:pause',
          filler: 'mdi:circle',
          volume: 'mdi:volume-high',
          volumeMute: 'mdi:volume-mute',
          fullscreen: 'mdi:fullscreen',
          fullscreenExit: 'mdi:fullscreen-exit',
          expand: 'mdi:chevron-down',
          menu: 'mdi:menu',
          subheader: 'mdi:menu-down',
          next2: 'mdi:chevron-right',
          prev2: 'mdi:chevron-left',
      },
    sets: {
        custom: {
            component: markRaw(Icon) as any,
        },
    },
  },
})
