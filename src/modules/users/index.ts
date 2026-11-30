import {defineAsyncComponent} from 'vue'
import type {AppModule} from '../types'
import AppearanceSettings from './components/settings/AppearanceSettings.vue'
import DefaultPageSettings from './components/settings/DefaultPageSettings.vue'
import LanguageSettings from './components/settings/LanguageSettings.vue'
import NavLayoutSettings from './components/settings/NavLayoutSettings.vue'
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
  enabled: () => true,
  settingsOrder: 0,
  settingsTitleKey: 'preferences.general',
  settingsComponents: [
    {component: LanguageSettings},
    {component: AppearanceSettings},
    {component: DefaultPageSettings},
    {component: NavLayoutSettings},
    {component: LinkedAccountsSection},
  ],
} satisfies AppModule
