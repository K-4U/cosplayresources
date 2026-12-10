import type {ViewMode} from '@/types/viewMode'
import type {AppModule} from '../types'
import StoresDashboardCard from './components/StoresDashboardCard.vue'
import StoresGuestCard from './components/StoresGuestCard.vue'
import StoresProfileSection from './components/StoresProfileSection.vue'
import StoresLayoutSettings from './components/settings/StoresLayoutSettings.vue'
import StoresSortSettings from './components/settings/StoresSortSettings.vue'
import {STORE_FEEDBACK_TARGET} from './feedback'
import storeNotifications from './notifications'
import {STORE_DRAFT_TYPE} from './drafts/storeDraftType'
import {defineAsyncComponent} from 'vue'
import StoreClosedPill from './components/StoreClosedPill.vue'

/** Stores module settings. Stored via `useSettings(STORES_MODULE_KEY, STORES_SETTINGS)`. */
export const STORES_MODULE_KEY = 'Store' as const

export type StoresSortKey = 'default' | 'name-asc' | 'name-desc' | 'votes-desc' | 'votes-asc'

export interface StoresSettings {
    [key: string]: unknown
    viewMode: ViewMode
    sortBy: StoresSortKey
}

export const STORES_SETTINGS: StoresSettings = {
    viewMode: 'grid',
    sortBy: 'default',
}

export const StoreModule = {
  key: STORES_MODULE_KEY,
  slug: 'stores',
    i18nKey: 'common.stores',
    icon: 'mdi:store',
    search: {
        type: 'store',
        icon: 'mdi:store',
        route: hit => `/stores/${encodeURIComponent(hit.slug || hit.id)}`,
        facts: defineAsyncComponent(() => import('./components/StoreSearchFacts.vue')),
        badge: {component: StoreClosedPill, show: hit => !!hit.closed},
        imageFit: 'contain',
        browseTo: '/stores',
    },
    menuItem: {to: '/stores'},
    goTo: [
        {id: 'favourites', labelKey: 'actions.go.favourite.stores', icon: 'mdi:heart', to: '/stores?quick=favourites', signedIn: true, inset: true},
        {id: 'mine', labelKey: 'actions.go.my.stores', icon: 'mdi:account', to: '/stores?quick=mine', signedIn: true, inset: true},
    ],
    groupActions: {
        Unauthenticated: ['read'],
        User: ['create', 'update:own', 'delete:own', 'report'],
        Moderator: ['create', 'update', 'delete'],
    },
    enabled: () => true,
    frontPageComponent: StoresDashboardCard,
    guestFrontPageComponent: StoresGuestCard,
    profileComponent: StoresProfileSection,
    draftType: STORE_DRAFT_TYPE,
    feedbackTarget: STORE_FEEDBACK_TARGET,
    notifications: storeNotifications,
    settingsTabs: [{
        entries: [
            {component: StoresLayoutSettings},
            {component: StoresSortSettings},
        ],
    }],
} satisfies AppModule
