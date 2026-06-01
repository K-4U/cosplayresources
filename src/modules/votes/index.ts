import type {AppModule} from '../types'

export const VoteModule = {
  key: 'Vote',
  slug: 'votes',
  category: 'community',
  publicRead: false,
  adminAccess: false,
  basePermissions: {create: true, delete: true},
  enabled: () => true,
  getActions: () => [] as const,
} satisfies AppModule
