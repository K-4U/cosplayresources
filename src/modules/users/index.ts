import type {AppModule} from '../types'

export const UserModule = {
  key: 'User',
  slug: 'users',
  category: 'users',
  publicRead: false,
  adminAccess: true,
  enabled: () => true,
  getActions: () => ['read', 'update', 'delete', 'admin'] as const,
} satisfies AppModule
