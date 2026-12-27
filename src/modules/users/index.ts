import {defineAsyncComponent} from 'vue'
import {type AppLanguage, DEFAULT_APP_LANGUAGE} from '@/plugins/i18n'
import {BETA} from '@amplify/modules/generic/shared/config'
import type {AppModule} from '../types'
import AppearanceSettings from './components/settings/AppearanceSettings.vue'
import DefaultPageSettings from './components/settings/DefaultPageSettings.vue'
import LanguageSettings from './components/settings/LanguageSettings.vue'

// Lazy, like the panel below. Only during the closed beta.
const InvitesAdminCard = defineAsyncComponent(() => import('./components/invites/InvitesAdminCard.vue'))

// Lazy: the panel pulls in the auth composables, which read the module list (a circular import otherwise).
const SecurityPanel = defineAsyncComponent(() => import('./components/security/SecurityPanel.vue'))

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
    /** Hostnames of other sites the person said "always load images from" for (`utils/externalImages.ts`). Empty = ask every time. */
    imageHosts: string[]
}

export const USERS_SETTINGS: UsersSettings = {
    themeMode: 'auto',
    language: DEFAULT_APP_LANGUAGE,
    defaultPage: 'home',
    hasSeenPreferencesHint: true,
    embedProviders: [],
    imageHosts: [],
}

// Lazy: it pulls in useAuth, which imports the CASL ability, which imports this module list (an import cycle).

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
    {id: 'security', labelKey: 'preferences.security.breadcrumb', icon: 'mdi:shield-lock-outline', to: '/preferences/security', signedIn: true, inset: true},
  ],
  enabled: () => true,
  adminComponents: BETA ? [{component: InvitesAdminCard}] : [],
  settingsTabs: [
    {
      slug: 'general',
      titleKey: 'preferences.general',
      icon: 'mdi:cog-outline',
      order: 0,
      entries: [
        {component: LanguageSettings},
        {component: AppearanceSettings},
        {component: DefaultPageSettings},
      ],
    },
    {
      slug: 'security',
      titleKey: 'preferences.security.breadcrumb',
      icon: 'mdi:shield-lock-outline',
      order: 1,
      keywordsKey: 'actions.keywords.security',
      panel: SecurityPanel,
    },
  ],
} satisfies AppModule
