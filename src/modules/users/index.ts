import {defineAsyncComponent} from 'vue'
import {type AppLanguage, DEFAULT_APP_LANGUAGE} from '@/plugins/i18n'
import type {AppModule} from '../types'
import AppearanceSettings from './components/settings/AppearanceSettings.vue'
import DefaultPageSettings from './components/settings/DefaultPageSettings.vue'
import LanguageSettings from './components/settings/LanguageSettings.vue'

/** Users module settings: the app-wide preferences (appearance, language, default page). Stored via `useSettings(USERS_MODULE_KEY, USERS_SETTINGS)`. */
export const USERS_MODULE_KEY = 'User' as const

export type ThemeMode = 'light' | 'dark' | 'auto'
export type DefaultPage = 'home' | 'stores' | 'tips'

/** sessionStorage flag set at the end of signup so the first-login "check your preferences" banner shows once. */
export const FIRST_LOGIN_PREFERENCES_BANNER_TRIGGER_KEY = 'cosplay-first-login-preferences-banner'

export interface UsersSettings {
    [key: string]: unknown
    themeMode: ThemeMode
    language: AppLanguage
    defaultPage: DefaultPage
    /** `false` only right after signup, until the user dismisses the preferences banner. */
    hasSeenPreferencesHint: boolean
    /** Ids of the embed providers (`src/utils/embedProviders.ts`) the person said "always load" for. Empty = ask every time. */
    embedProviders: string[]
}

export const USERS_SETTINGS: UsersSettings = {
    themeMode: 'auto',
    language: DEFAULT_APP_LANGUAGE,
    defaultPage: 'home',
    hasSeenPreferencesHint: true,
    embedProviders: [],
}

// Lazy: it pulls in useAuth, which imports the CASL ability, which imports this module list (an import cycle).
const LinkedAccountsSection = defineAsyncComponent(() => import('./components/preferences/LinkedAccountsSection.vue'))

export const UsersModule = {
  key: USERS_MODULE_KEY,
  slug: 'users',
  i18nKey: 'common.users',
  icon: 'mdi:shield-account',
  search: {
    type: 'profile',
    icon: 'mdi:account',
    route: hit => {
      const username = (hit.subtitle || hit.title || '').trim()
      return username ? `/profile/${encodeURIComponent(username)}` : null
    },
    imageShape: 'circle',
  },
  groupActions: {
    Unauthenticated: ['read', 'create'],
    User: ['update:own', 'delete:own'],
  },
  // The two pages of the user menu.
  goTo: [
    {id: 'profile', labelKey: 'userMenu.yourProfile', icon: 'mdi:account-circle', to: ({username}) => (username ? `/profile/@${username}` : '/profile'), signedIn: true},
    {id: 'preferences', labelKey: 'userMenu.preferences', icon: 'mdi:cog-outline', to: '/preferences', signedIn: true},
  ],
  enabled: () => true,
  settingsOrder: 0,
  settingsTitleKey: 'preferences.general',
  settingsComponents: [
    {component: LanguageSettings},
    {component: AppearanceSettings},
    {component: DefaultPageSettings},
    {component: LinkedAccountsSection},
  ],
} satisfies AppModule
