import type {AppModule} from '../types'
import TipsDashboardCard from './components/TipsDashboardCard.vue'
import TipsGuestCard from './components/TipsGuestCard.vue'
import TipsProfileSection from './components/TipsProfileSection.vue'
import TipsLayoutSettings from './components/settings/TipsLayoutSettings.vue'
import TipsSortSettings from './components/settings/TipsSortSettings.vue'
import TipWizardSettings from './components/settings/TipWizardSettings.vue'
import {TIP_DRAFT_TYPE} from './drafts/tipDraftType'
import tipNotifications from './notifications'
import {TIPS_MODULE_KEY} from './settings'

export const TipModule = {
  key: TIPS_MODULE_KEY,
  slug: 'tips',
  i18nKey: 'common.tips',
  icon: 'mdi:lightbulb-on',
  menuItem: {to: '/tips'},
  goTo: [
    {id: 'favourites', labelKey: 'actions.goFavouriteTips', icon: 'mdi:heart', to: '/tips?quick=favourites', signedIn: true, inset: true},
    {id: 'mine', labelKey: 'actions.goMyTips', icon: 'mdi:account', to: '/tips?quick=mine', signedIn: true, inset: true},
  ],
  groupActions: {
    Unauthenticated: ['read'],
    User: ['create', 'update:own', 'delete:own'],
    Moderator: ['create', 'update', 'delete'],
  },
  enabled: () => true,
  frontPageComponent: TipsDashboardCard,
  guestFrontPageComponent: TipsGuestCard,
  profileComponent: TipsProfileSection,
  draftType: TIP_DRAFT_TYPE,
  settingsComponents: [
    {component: TipsLayoutSettings},
    {component: TipsSortSettings},
    {component: TipWizardSettings, ability: {action: 'create'}},
  ],
  notifications: tipNotifications,
} satisfies AppModule
