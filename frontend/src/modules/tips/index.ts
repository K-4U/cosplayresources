import type {AppModule} from '../types'
import TipsDashboardCard from './components/TipsDashboardCard.vue'
import TipsGuestCard from './components/TipsGuestCard.vue'
import TipsProfileSection from './components/TipsProfileSection.vue'

export const TipModule = {
  key: 'Tip',
  slug: 'tips',
  i18nKey: 'common.tips',
  icon: 'mdi:lightbulb-on',
  menuItem: {to: '/tips'},
  groupActions: {
    Unauthenticated: ['read'],
    User: ['create', 'update:own', 'delete:own'],
    Moderator: ['create', 'update', 'delete'],
  },
  enabled: () => true,
  frontPageComponent: TipsDashboardCard,
  guestFrontPageComponent: TipsGuestCard,
  profileComponent: TipsProfileSection,
} satisfies AppModule
