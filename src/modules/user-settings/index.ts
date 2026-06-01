import type {AppModule} from '../types'

export const UserSettingsModule = {
  key: 'UserSettings',
  slug: 'user-settings',
  category: 'system',
  publicRead: false,
  adminAccess: false,
  basePermissions: undefined,
  enabled: () => true,
  getActions: () => [] as const,
} satisfies AppModule
