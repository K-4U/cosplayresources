import type {AppModule} from '../types'

export const TagModule = {
  key: 'Tag',
  slug: 'tags',
  category: 'taxonomy',
  publicRead: true,
  adminAccess: true,
  basePermissions: {read: true},
  enabled: () => true,
  getActions: () => ['read', 'create', 'update', 'delete', 'admin'] as const,
} satisfies AppModule
