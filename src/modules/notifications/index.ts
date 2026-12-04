import {defineAsyncComponent} from 'vue'
import type {AppModule} from '../types'
import {NOTIFICATIONS_MODULE_KEY} from './settings'

// Imports `useAuth` (to show staff alerts to staff only), which reaches CASL: async, to avoid an import cycle.
const NotificationSettings = defineAsyncComponent(() => import('./components/settings/NotificationSettings.vue'))

export const NotificationsModule = {
  key: NOTIFICATIONS_MODULE_KEY,
  slug: 'notifications',
  i18nKey: 'notifications.title',
  icon: 'mdi:bell',
  // Your own rows only (the model is owner-only); signing in is what opens the page and the bell.
  groupActions: {
    User: ['update:own', 'delete:own'],
  },
  enabled: () => true,
  goTo: [
    {id: 'list', labelKey: 'notifications.title', icon: 'mdi:bell', to: '/notifications', signedIn: true},
  ],
  settingsComponents: [
    // Everyone signed in sees it; `read` is not granted on the module (the rows are private), so check `update`.
    {component: NotificationSettings, ability: {action: 'update'}},
  ],
  settingsOrder: 50,
} satisfies AppModule
