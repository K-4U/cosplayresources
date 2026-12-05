import type {AppModule} from '../types'
import FeedbackAdminCard from './components/FeedbackAdminCard.vue'

/**
 * The generic reports and suggested edits engine (`./registry.ts`, `./types.ts`, the dialogs and cards in `./components/`)
 * and the moderators' queue (`./admin/`, `/admin/feedback`). A module that takes reports and suggestions registers a
 * `feedbackTarget` on its own `AppModule` (see `./types.ts`) and grants its people `report` in its own `groupActions`.
 *
 * What this module grants is the REVIEW of what was filed: Moderators work the queue (`review`, Admin has everything).
 * Deciding on one's own item is the item's owner, not a right on this module. The Lambda stays authoritative (the
 * `reviewQueue` query is for the Admin and Moderator groups only); CASL only decides what the interface offers.
 */
export const FeedbackModule = {
  key: 'Feedback',
  slug: 'feedback',
  i18nKey: 'feedback.title',
  icon: 'mdi:message-alert',
  groupActions: {
    Moderator: ['review'],
  },
  // The queue's card carries a live "N waiting" number, so it is a component and not an `adminCard` page meta.
  adminComponents: [{component: FeedbackAdminCard, ability: {action: 'review'}}],
  enabled: () => true,
} satisfies AppModule
