import type {AppModule} from '../types'

export const AuditLogModule = {
  key: 'AuditLog',
  slug: 'audit-log',
  category: 'users',
  publicRead: false,
  adminAccess: true,
  enabled: () => true,
  getActions: () => ['read', 'admin'] as const,
} satisfies AppModule
