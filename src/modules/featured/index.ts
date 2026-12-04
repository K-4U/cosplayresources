import type {AppModule} from '../types'
import featuredNotifications from './notifications'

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
  notifications: featuredNotifications,
} satisfies AppModule
