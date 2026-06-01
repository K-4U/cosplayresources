import type {AppModule} from '../types'

export const StoreModule = {
  key: 'Store',
  slug: 'stores',
  category: 'content',
  publicRead: true,
  adminAccess: true,
  basePermissions: {read: true, create: true, update: true, delete: true},
  enabled: () => true,
  getActions: () => ['read', 'create', 'update', 'delete', 'admin'] as const,
} satisfies AppModule
