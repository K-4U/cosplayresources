import 'vuetify/styles'
import {createVuetify} from 'vuetify'
import {markRaw} from 'vue'
import {Icon} from '@iconify/vue'

const myCustomLightTheme = {
  dark: false,
  colors: {
    background: '#F8FAFC',
    surface: '#FFFFFF',
    primary: '#0D9488', // Teal 600
    'primary-darken-1': '#0F766E',
    secondary: '#0EA5E9', // Sky 500
    'secondary-darken-1': '#0284C7',
    error: '#EF4444',
    info: '#3B82F6',
    success: '#10B981',
    warning: '#F59E0B',
  },
}

const myCustomDarkTheme = {
  dark: true,
  colors: {
    background: '#0F172A', // Slate 900
    surface: '#1E293B', // Slate 800
    primary: '#2DD4BF', // Teal 400
    'primary-darken-1': '#14B8A6',
    secondary: '#38BDF8', // Sky 400
    'secondary-darken-1': '#0EA5E9',
    error: '#F87171',
    info: '#60A5FA',
    success: '#34D399',
    warning: '#FBBF24',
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
                rounded: '0',
                size: 'default',
            },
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
