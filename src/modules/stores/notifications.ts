import {defineNotifications} from '../notifications/declarations'

/**
 * What the Stores module notifies about (producers: the store-locations Lambda). PURE TypeScript, see
 * `src/modules/notifications/declarations.ts`. The module key is `STORES_MODULE_KEY` ('Store'); a unit test keeps them equal.
 */
export default defineNotifications({
  module: 'Store',
  types: {
    // A moderator approved or rejected a branch you suggested. Moderation outcomes are always on.
    suggestionDecided: {
      category: 'outcome',
      audience: 'user',
      mutable: false,
      params: {decision: 'string', reason: 'string?'},
      link: (target) => `/stores/${target.id}`,
    },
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
    // Staff alerts: one row per Admin / Moderator, opens the review queue.
    suggestionFiled: {
      category: 'staff',
      audience: 'staff',
      mutable: true,
      link: () => '/stores/admin/locations',
    },
    reportFiled: {
      category: 'staff',
      audience: 'staff',
      mutable: true,
      params: {reason: 'string'},
      link: () => '/stores/admin/locations',
    },
  },
})
