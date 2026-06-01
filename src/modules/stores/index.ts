import type {AppModule} from '../types'
import StoresDashboardCard from './components/StoresDashboardCard.vue'
import StoresGuestCard from './components/StoresGuestCard.vue'
import StoresProfileSection from './components/StoresProfileSection.vue'

export const StoreModule = {
  key: 'Store',
  slug: 'stores',
  category: 'content',
  publicRead: true,
  adminAccess: true,
  enabled: () => true,
  getActions: () => ['read', 'create', 'update', 'delete', 'admin'] as const,
    frontPageComponent: StoresDashboardCard,
    guestFrontPageComponent: StoresGuestCard,
    profileComponent: StoresProfileSection,
} satisfies AppModule
