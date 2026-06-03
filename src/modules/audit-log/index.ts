import type {AppModule} from '../types'

export const AuditLogModule = {
  key: 'AuditLog',
  slug: 'audit-log',
    groupActions: {},
  enabled: () => true,
} satisfies AppModule
