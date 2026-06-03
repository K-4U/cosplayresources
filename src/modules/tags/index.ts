import type {AppModule} from '../types'

export const TagModule = {
  key: 'Tag',
  slug: 'tags',
  groupActions: {
    Unauthenticated: ['read'],
  },
  enabled: () => true,
} satisfies AppModule
