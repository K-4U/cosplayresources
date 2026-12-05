import type {AppModule} from '../types'
import StoresDashboardCard from './components/StoresDashboardCard.vue'
import StoresGuestCard from './components/StoresGuestCard.vue'
import StoresProfileSection from './components/StoresProfileSection.vue'
import StoresLayoutSettings from './components/settings/StoresLayoutSettings.vue'
import StoresSortSettings from './components/settings/StoresSortSettings.vue'
import {STORE_FEEDBACK_TARGET} from './feedback'
import storeNotifications from './notifications'
import {STORE_DRAFT_TYPE} from './drafts/storeDraftType'
import {STORES_MODULE_KEY} from './settings'

export const StoreModule = {
  key: STORES_MODULE_KEY,
  slug: 'stores',
    i18nKey: 'common.stores',
    icon: 'mdi:store',
    menuItem: {to: '/stores'},
    goTo: [
        {id: 'favourites', labelKey: 'actions.goFavouriteStores', icon: 'mdi:heart', to: '/stores?quick=favourites', signedIn: true, inset: true},
        {id: 'mine', labelKey: 'actions.goMyStores', icon: 'mdi:account', to: '/stores?quick=mine', signedIn: true, inset: true},
    ],
    groupActions: {
        Unauthenticated: ['read'],
        User: ['create', 'update:own', 'delete:own'],
        Moderator: ['create', 'update', 'delete', 'review'],
    },
    enabled: () => true,
    frontPageComponent: StoresDashboardCard,
    guestFrontPageComponent: StoresGuestCard,
    profileComponent: StoresProfileSection,
    draftType: STORE_DRAFT_TYPE,
    feedbackTarget: STORE_FEEDBACK_TARGET,
    notifications: storeNotifications,
    settingsComponents: [
        {component: StoresLayoutSettings},
        {component: StoresSortSettings},
    ],
} satisfies AppModule
