import type {AppModule} from '../types'

export const UserModule = {
  key: 'User',
  slug: 'users',
  groupActions: {},
  enabled: () => true,
} satisfies AppModule
