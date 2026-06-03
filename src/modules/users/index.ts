import type {AppModule} from '../types'

export const UsersModule = {
  key: 'User',
  slug: 'users',
  groupActions: {
    Unauthenticated: ['read', 'create'],
    User: ['update:own', 'delete:own'],
    Moderator: ['update', 'delete'],
  },
  enabled: () => true,
} satisfies AppModule
