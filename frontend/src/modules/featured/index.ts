import type {AppModule} from '../types'

export const FeaturedModule = {
  key: 'Featured',
  slug: 'featured',
  i18nKey: 'common.featured',
  icon: 'mdi:star-circle-outline',
  groupActions: {
    Unauthenticated: ['read'],
    Moderator: ['create', 'update', 'delete', 'admin'],
  },
  enabled: () => true,
} satisfies AppModule
