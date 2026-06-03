import type {AppModule} from '../types'

export const ProfileModule = {
  key: 'Profile',
  slug: 'profile',
    groupActions: {
        Unauthenticated: ['read'],
        User: ['update:own'],
    },
  enabled: () => true,
} satisfies AppModule
