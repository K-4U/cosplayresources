import type {AppModule} from '../types'

export const MaterialModule = {
  key: 'Material',
  slug: 'materials',
    groupActions: {
        Unauthenticated: ['read'],
    },
  enabled: () => true,
} satisfies AppModule
