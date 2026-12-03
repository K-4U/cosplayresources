import {defineAsyncComponent} from 'vue'
import type {AppModule} from '../types'
import AppearanceSettings from './components/settings/AppearanceSettings.vue'
import DefaultPageSettings from './components/settings/DefaultPageSettings.vue'
import LanguageSettings from './components/settings/LanguageSettings.vue'
import {USERS_MODULE_KEY} from './settings'

// Lazy: it pulls in useAuth, which imports the CASL ability, which imports this module list (an import cycle).
const LinkedAccountsSection = defineAsyncComponent(() => import('./components/preferences/LinkedAccountsSection.vue'))

export const UsersModule = {
  key: USERS_MODULE_KEY,
  slug: 'users',
  i18nKey: 'common.users',
  icon: 'mdi:shield-account',
  groupActions: {
    Unauthenticated: ['read', 'create'],
    User: ['update:own', 'delete:own'],
    Moderator: ['update', 'delete'],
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
