import {feedbackNotificationTypes} from '../feedback/notificationTypes'
import {defineNotifications} from '../notifications/declarations'

/**
 * What the Tips module notifies about (producer: the engagement-notifier Lambda, fed by the Vote and TipFavourite table
 * streams). PURE TypeScript, see `src/modules/notifications/declarations.ts`. Module key: `TipModule` ('Tip').
 * Milestones only (ladders: `src/modules/notifications/milestones.ts`); a downvote never notifies, a favourite is
 * counted, never named (favourites are private to the person who made them).
 * Reports on a tip (`src/modules/tips/feedback.ts`): only staff decide them and the author is not told one was filed, so
 * just the staff alert and the answer to the reporter are declared, plus the author's "a moderator took your tip offline".
 */
const {reportReceived, suggestionReceived, suggestionFiled, suggestionDecided, ...feedbackTypes} =
  feedbackNotificationTypes({targetLink: (id) => `/tips/${id}`, reviewLink: '/admin/feedback'})

export default defineNotifications({
  module: 'Tip',
  types: {
    ...feedbackTypes,
    // A moderator took your tip offline after a report (the reason is a code, see `notifications.reasons`). Always on.
    unpublished: {
      category: 'outcome',
      audience: 'user',
      mutable: false,
      params: {reason: 'string'},
      link: (target) => `/tips/${target.id}`,
    },
    upvoteMilestone: {
      category: 'engagement',
      audience: 'user',
      mutable: true,
      params: {count: 'number'},
      link: (target) => `/tips/${target.id}`,
    },
    favouriteMilestone: {
      category: 'engagement',
      audience: 'user',
      mutable: true,
      params: {count: 'number'},
      link: (target) => `/tips/${target.id}`,
    },
  },
})
