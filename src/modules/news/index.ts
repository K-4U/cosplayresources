import type {AppModule} from '../types'
import NewsDashboardCard from './components/NewsDashboardCard.vue'
import NewsGuestCard from './components/NewsGuestCard.vue'
import NewsProfileSection from './components/NewsProfileSection.vue'
import {NEWS_DRAFT_TYPE} from './drafts/newsDraftType'

export const NewsModule = {
  key: 'News',
  slug: 'news',
  i18nKey: 'common.news',
  icon: 'mdi:newspaper-variant',
  search: {
    type: 'news',
    icon: 'mdi:newspaper-variant-outline',
    route: hit => `/news/${encodeURIComponent(hit.slug || hit.id)}`,
    browseTo: '/news',
  },
  menuItem: {to: '/news'},
  groupActions: {
    Unauthenticated: ['read'],
    Moderator: ['create', 'update', 'delete'],
  },
  enabled: () => true,
  frontPageComponent: NewsDashboardCard,
  guestFrontPageComponent: NewsGuestCard,
  profileComponent: NewsProfileSection,
  draftType: NEWS_DRAFT_TYPE,
} satisfies AppModule
