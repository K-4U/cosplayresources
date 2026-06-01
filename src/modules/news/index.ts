import type {AppModule} from '../types'

export const NewsModule = {
  key: 'News',
  slug: 'news',
  category: 'content',
  publicRead: true,
  adminAccess: true,
  basePermissions: {read: true},
  enabled: () => true,
  getActions: () => ['read', 'create', 'update', 'delete', 'admin'] as const,
} satisfies AppModule
