import type {AppModule} from '../types'
import NewsDashboardCard from './components/NewsDashboardCard.vue'
import NewsGuestCard from './components/NewsGuestCard.vue'

export const NewsModule = {
  key: 'News',
  slug: 'news',
  category: 'content',
  publicRead: true,
  adminAccess: true,
  enabled: () => true,
  getActions: () => ['read', 'create', 'update', 'delete', 'admin'] as const,
  frontPageComponent: NewsDashboardCard,
  guestFrontPageComponent: NewsGuestCard,
} satisfies AppModule
