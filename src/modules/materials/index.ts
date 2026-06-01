import type {AppModule} from '../types'

export const MaterialModule = {
  key: 'Material',
  slug: 'materials',
  category: 'taxonomy',
  publicRead: true,
  adminAccess: true,
  basePermissions: {read: true},
  enabled: () => true,
  getActions: () => ['read', 'create', 'update', 'delete', 'admin'] as const,
} satisfies AppModule
