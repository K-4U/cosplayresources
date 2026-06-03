import type {AppModule} from '../types'
import NewsDashboardCard from './components/NewsDashboardCard.vue'
import NewsGuestCard from './components/NewsGuestCard.vue'

export const NewsModule = {
  key: 'News',
  slug: 'news',
  groupActions: {
    Unauthenticated: ['read'],
    Moderator: ['create', 'update', 'delete'],
  },
  enabled: () => true,
  frontPageComponent: NewsDashboardCard,
  guestFrontPageComponent: NewsGuestCard,
} satisfies AppModule
