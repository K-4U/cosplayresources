import type {AppModule} from '../types'

export const RolePermissionModule = {
  key: 'RolePermission',
  slug: 'role-permission',
  category: 'system',
  publicRead: false,
  adminAccess: true,
  basePermissions: undefined,
  enabled: () => true,
  getActions: () => ['admin'] as const,
} satisfies AppModule
