import 'vuetify/styles'
import { createVuetify } from 'vuetify'
import { aliases, mdi } from 'vuetify/iconsets/mdi'
import '@mdi/font/css/materialdesignicons.css'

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
  theme: {
    defaultTheme: 'light',
    themes: {
      light: myCustomLightTheme,
      dark: myCustomDarkTheme,
    },
  },
  icons: {
    defaultSet: 'mdi',
    aliases,
    sets: {
      mdi,
    },
  },
})
