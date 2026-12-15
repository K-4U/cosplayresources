import {feedbackNotificationTypes} from '../feedback/notificationTypes'
import {defineNotifications} from '../notifications/declarations'

/**
 * What the Stores module notifies about (producer: the feedback Lambda, with the engagement streams). PURE TypeScript, see
 * `src/modules/notifications/declarations.ts`. The module key is `STORES_MODULE_KEY` ('Store'); a unit test keeps them equal.
 */
// Store owners neither file nor see feedback on their own store (only staff decide), so nobody is told one was received.
const {reportReceived, suggestionReceived, ...feedbackTypes} =
  feedbackNotificationTypes({targetLink: (id) => `/stores/${id}`, reviewLink: '/admin/feedback'})

export default defineNotifications({
  module: 'Store',
  types: {
    // Reports (on the store or on one of its branches) and suggested edits (a field, or a new branch): shared with every
    // module that takes them, see `src/modules/feedback/notificationTypes.ts`.
    ...feedbackTypes,

    // Milestones of upvotes / favourites on a store you own (ladders: `src/modules/notifications/milestones.ts`).
    upvoteMilestone: {
      category: 'engagement',
      audience: 'user',
      mutable: true,
      params: {count: 'number'},
      link: (target) => `/stores/${target.id}`,
    },
    favouriteMilestone: {
      category: 'engagement',
      audience: 'user',
      mutable: true,
      params: {count: 'number'},
      link: (target) => `/stores/${target.id}`,
    },
    // A moderator took your store offline (the reason is on the store page and in the editor). Always on.
    unpublished: {
      category: 'outcome',
      audience: 'user',
      mutable: false,
      params: {reason: 'string'},
      link: (target) => `/stores/${target.id}`,
    },
    // A moderator marked your store as closed / reopened it. Always on.
    storeClosed: {
      category: 'outcome',
      audience: 'user',
      mutable: false,
      link: (target) => `/stores/${target.id}`,
    },
    storeReopened: {
      category: 'outcome',
      audience: 'user',
      mutable: false,
      link: (target) => `/stores/${target.id}`,
    },
  },
})
