import type {AppModule} from '../types'

export const VoteModule = {
  key: 'Vote',
  slug: 'votes',
  category: 'community',
  publicRead: false,
  adminAccess: false,
  enabled: () => true,
  getActions: () => [] as const,
} satisfies AppModule
