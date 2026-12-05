import {defineAsyncComponent} from 'vue'
import type {AppModule} from '../types'
import {allDeclaredTypes, NOTIFICATIONS_MODULE_KEY, typeSettingKey} from './registry'
import {DEFAULT_SOUND_ID} from './sounds'

/**
 * Notifications module settings, stored via `useSettings(NOTIFICATIONS_MODULE_KEY, NOTIFICATION_SETTINGS)`.
 * One boolean per MUTABLE type (key `<module>.<type>`, default on) is generated from the modules' declarations, so a
 * new type needs no change here; moderation outcomes are never mutable and have no switch.
 */
export interface NotificationSettings {
    [key: string]: unknown
    /** A short "ding" when a notification arrives while the app is open. */
    soundEnabled: boolean
    /** Which sound rings: an id from `sounds.ts` (the file name in public/sounds without the extension). */
    soundId: string
}

export const NOTIFICATION_SETTINGS: NotificationSettings = {
    soundEnabled: true,
    soundId: DEFAULT_SOUND_ID,
    ...Object.fromEntries(
        allDeclaredTypes()
            .filter(({declaration}) => declaration.mutable)
            .map(({module, type}) => [typeSettingKey(module, type), true]),
    ),
}

// Imports `useAuth` (to show staff alerts to staff only), which reaches CASL: async, to avoid an import cycle.
const NotificationSettings = defineAsyncComponent(() => import('./components/settings/NotificationSettings.vue'))

export {NOTIFICATIONS_MODULE_KEY}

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
