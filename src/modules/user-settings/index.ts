import type {AppModule} from '../types'

export const UserSettingsModule = {
  key: 'UserSettings',
  slug: 'user-settings',
  category: 'system',
  publicRead: false,
  adminAccess: false,
  enabled: () => true,
  getActions: () => [] as const,
} satisfies AppModule
