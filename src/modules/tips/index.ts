import type {AppModule} from '../types'
import TipsDashboardCard from './components/TipsDashboardCard.vue'
import TipsGuestCard from './components/TipsGuestCard.vue'
import TipsProfileSection from './components/TipsProfileSection.vue'
import TipsLayoutSettings from './components/settings/TipsLayoutSettings.vue'
import TipsSortSettings from './components/settings/TipsSortSettings.vue'
import TipWizardSettings from './components/settings/TipWizardSettings.vue'
import {TIP_DRAFT_TYPE} from './drafts/tipDraftType'
import {TIPS_MODULE_KEY} from './settings'

export const TipModule = {
  key: TIPS_MODULE_KEY,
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
  draftType: TIP_DRAFT_TYPE,
  settingsComponents: [
    {component: TipsLayoutSettings},
    {component: TipsSortSettings},
    {component: TipWizardSettings, ability: {action: 'create'}},
  ],
} satisfies AppModule
