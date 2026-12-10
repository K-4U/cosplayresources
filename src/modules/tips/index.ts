import type {ViewMode} from '@/types/viewMode'
import type {AppModule} from '../types'
import TipsDashboardCard from './components/TipsDashboardCard.vue'
import TipsGuestCard from './components/TipsGuestCard.vue'
import TipsProfileSection from './components/TipsProfileSection.vue'
import TipsLayoutSettings from './components/settings/TipsLayoutSettings.vue'
import TipsSortSettings from './components/settings/TipsSortSettings.vue'
import TipWizardSettings from './components/settings/TipWizardSettings.vue'
import {TIP_DRAFT_TYPE} from './drafts/tipDraftType'
import {TIP_FEEDBACK_TARGET} from './feedback'
import tipNotifications from './notifications'
import {defineAsyncComponent} from 'vue'

/** Tips module settings. Stored via `useSettings(TIPS_MODULE_KEY, TIPS_SETTINGS)`. */
export const TIPS_MODULE_KEY = 'Tip' as const

export type TipsSortKey = 'default' | 'title-asc' | 'title-desc' | 'votes-desc' | 'votes-asc'

export interface TipsSettings {
  [key: string]: unknown
  viewMode: ViewMode
  sortBy: TipsSortKey
  /** `true` skips the step-by-step creation wizard and opens the editor directly. */
  wizardDisabled: boolean
}

export const TIPS_SETTINGS: TipsSettings = {
  viewMode: 'grid',
  sortBy: 'default',
  wizardDisabled: false,
}

export const TipModule = {
  key: TIPS_MODULE_KEY,
  slug: 'tips',
  i18nKey: 'common.tips',
  icon: 'mdi:lightbulb-on',
  search: {
    type: 'tip',
    icon: 'mdi:lightbulb-on',
    route: hit => `/tips/${encodeURIComponent(hit.slug || hit.id)}`,
    facts: defineAsyncComponent(() => import('./components/TipSearchFacts.vue')),
    byline: (hit, t) => hit.author ? {text: t('search.by', {name: hit.author}), highlight: false} : null,
    browseTo: '/tips',
  },
  menuItem: {to: '/tips'},
  goTo: [
    {id: 'favourites', labelKey: 'actions.go.favourite.tips', icon: 'mdi:heart', to: '/tips?quick=favourites', signedIn: true, inset: true},
    {id: 'mine', labelKey: 'actions.go.my.tips', icon: 'mdi:account', to: '/tips?quick=mine', signedIn: true, inset: true},
  ],
  groupActions: {
    Unauthenticated: ['read'],
    User: ['create', 'update:own', 'delete:own', 'report'],
    Moderator: ['create', 'update', 'delete'],
  },
  enabled: () => true,
  frontPageComponent: TipsDashboardCard,
  guestFrontPageComponent: TipsGuestCard,
  profileComponent: TipsProfileSection,
  draftType: TIP_DRAFT_TYPE,
  feedbackTarget: TIP_FEEDBACK_TARGET,
  settingsTabs: [{
    entries: [
      {component: TipsLayoutSettings},
      {component: TipsSortSettings},
      {component: TipWizardSettings, ability: {action: 'create'}},
    ],
  }],
  notifications: tipNotifications,
} satisfies AppModule
