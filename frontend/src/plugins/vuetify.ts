import 'vuetify/styles'
import {createVuetify} from 'vuetify'
import {markRaw} from 'vue'
import {Icon} from '@iconify/vue'

const myCustomLightTheme = {
  dark: false,
  colors: {
    background: '#F5EFE6', // Kraft cream
    surface: '#FBF7F0', // Raised kraft
    primary: '#B5502F', // Terracotta
    'primary-darken-1': '#9C4527',
    secondary: '#5C6B3C', // Olive
    'secondary-darken-1': '#4C5A30',
    error: '#B3432E',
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
    primary: '#E08655', // Terracotta (light)
    'primary-darken-1': '#C96F42',
    secondary: '#92A66C', // Olive (light)
    'secondary-darken-1': '#7E9459',
    error: '#D97A62',
    info: '#7FA3C2',
    success: '#92A66C',
    warning: '#D9A94F',
  },
}

export default createVuetify({
    defaults: {
        VBtn: {
            class: 'text-none font-weight-bold',
            rounded: 'xl',
            size: 'large',
            variant: 'tonal',
        },
        VBtnToggle: {
            VBtn: {
                rounded: 'xl',
                size: 'default',
            },
        },
        VCard: {
            rounded: '0',
            elevation: 0,
        },
        VSheet: {
            rounded: '0',
        },
    },
  theme: {
    defaultTheme: 'light',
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
