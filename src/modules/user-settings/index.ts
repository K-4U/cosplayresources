import type {AppModule} from '../types'

export const UserSettingsModule = {
  key: 'UserSettings',
  slug: 'user-settings',
  groupActions: {},
  enabled: () => true,
} satisfies AppModule
