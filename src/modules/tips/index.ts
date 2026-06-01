import type {AppModule} from '../types'
import TipsDashboardCard from './components/TipsDashboardCard.vue'
import TipsGuestCard from './components/TipsGuestCard.vue'
import TipsProfileSection from './components/TipsProfileSection.vue'

export const TipModule = {
  key: 'Tip',
  slug: 'tips',
  category: 'content',
  publicRead: true,
  adminAccess: true,
  enabled: () => true,
  getActions: () => ['read', 'create', 'update', 'delete', 'admin'] as const,
    frontPageComponent: TipsDashboardCard,
    guestFrontPageComponent: TipsGuestCard,
    profileComponent: TipsProfileSection,
} satisfies AppModule
