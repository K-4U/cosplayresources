import type {AppModule} from '../types'

export const VoteModule = {
  key: 'Vote',
  slug: 'votes',
  groupActions: {},
  enabled: () => true,
} satisfies AppModule
