import {feedbackNotificationTypes} from '../feedback/notificationTypes'
import {defineNotifications} from '../notifications/declarations'

/**
 * What the Stores module notifies about (producers: the store-locations and feedback Lambdas). PURE TypeScript, see
 * `src/modules/notifications/declarations.ts`. The module key is `STORES_MODULE_KEY` ('Store'); a unit test keeps them equal.
 */
const feedbackTypes = feedbackNotificationTypes({targetLink: (id) => `/stores/${id}`, reviewLink: '/admin/stores/review'})

export default defineNotifications({
  module: 'Store',
  types: {
    // Reports and suggested edits on a store (shared with every module that takes them, see `src/modules/feedback/notificationTypes.ts`).
    // The shop branches reuse `reportFiled`, `suggestionFiled` and `suggestionDecided`: their params stay valid and their
    // sentences are the variants `locationFlag` / `locationSuggestion` (the target kind) and `approved` / `rejected`.
    ...feedbackTypes,
    reportFiled: {...feedbackTypes.reportFiled, targetKinds: ['locationFlag']},
    suggestionFiled: {...feedbackTypes.suggestionFiled, targetKinds: ['locationSuggestion']},

    // A moderator handled a branch report you filed.
    reportHandled: {
      category: 'outcome',
      audience: 'user',
      mutable: false,
      params: {outcome: 'string'},
      link: (target) => `/stores/${target.id}`,
    },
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
