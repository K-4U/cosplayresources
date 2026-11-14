import type {AppModule} from '../types'
import StoresDashboardCard from './components/StoresDashboardCard.vue'
import StoresGuestCard from './components/StoresGuestCard.vue'
import StoresProfileSection from './components/StoresProfileSection.vue'

export const StoreModule = {
  key: 'Store',
  slug: 'stores',
    i18nKey: 'common.stores',
    icon: 'mdi:store',
    menuItem: {to: '/stores'},
    groupActions: {
        Unauthenticated: ['read'],
        User: ['create', 'update:own', 'delete:own'],
        Moderator: ['create', 'update', 'delete'],
    },
    enabled: () => true,
    frontPageComponent: StoresDashboardCard,
    guestFrontPageComponent: StoresGuestCard,
    profileComponent: StoresProfileSection,
} satisfies AppModule
