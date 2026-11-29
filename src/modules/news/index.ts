import type {AppModule} from '../types'
import NewsDashboardCard from './components/NewsDashboardCard.vue'
import NewsGuestCard from './components/NewsGuestCard.vue'
import NewsProfileSection from './components/NewsProfileSection.vue'

export const NewsModule = {
  key: 'News',
  slug: 'news',
  i18nKey: 'common.news',
  icon: 'mdi:newspaper-variant',
  menuItem: {to: '/news'},
  groupActions: {
    Unauthenticated: ['read'],
    Moderator: ['create', 'update', 'delete'],
  },
  enabled: () => true,
  frontPageComponent: NewsDashboardCard,
  guestFrontPageComponent: NewsGuestCard,
  profileComponent: NewsProfileSection,
} satisfies AppModule
