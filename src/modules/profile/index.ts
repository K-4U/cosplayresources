import type {AppModule} from '../types'

export const ProfileModule = {
  key: 'Profile',
  slug: 'profile',
  category: 'users',
  publicRead: true,
  adminAccess: true,
  basePermissions: {read: true},
  enabled: () => true,
  getActions: () => ['read', 'update', 'delete', 'admin'] as const,
} satisfies AppModule
