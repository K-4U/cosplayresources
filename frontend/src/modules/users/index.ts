import type {AppModule} from '../types'

export const UsersModule = {
  key: 'User',
  slug: 'users',
  i18nKey: 'common.users',
  icon: 'mdi:shield-account',
  groupActions: {
    Unauthenticated: ['read', 'create'],
    User: ['update:own', 'delete:own'],
    Moderator: ['update', 'delete'],
  },
  enabled: () => true,
} satisfies AppModule
