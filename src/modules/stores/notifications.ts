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
    // The decision on a report / a suggested edit you filed on a store.
    storeReportDecided: {
      category: 'outcome',
      audience: 'user',
      mutable: false,
      params: {outcome: 'string'},
      link: (target) => `/stores/${target.id}`,
    },
    storeSuggestionDecided: {
      category: 'outcome',
      audience: 'user',
      mutable: false,
      params: {decision: 'string', field: 'string', reason: 'string?'},
      link: (target) => `/stores/${target.id}`,
    },
    // Somebody else reported your store / suggested a change to it: you may decide it yourself.
    storeReportReceived: {
      category: 'engagement',
      audience: 'user',
      mutable: true,
      params: {reason: 'string'},
      link: (target) => `/stores/${target.id}`,
    },
    storeSuggestionReceived: {
      category: 'engagement',
      audience: 'user',
      mutable: true,
      params: {field: 'string'},
      link: (target) => `/stores/${target.id}`,
    },
    // Staff alerts for the store review queue.
    storeReportFiled: {
      category: 'staff',
      audience: 'staff',
      mutable: true,
      params: {reason: 'string'},
      link: () => '/admin/stores/review',
    },
    storeSuggestionFiled: {
      category: 'staff',
      audience: 'staff',
      mutable: true,
      params: {field: 'string'},
      link: () => '/admin/stores/review',
    },

    // Staff alerts: one row per Admin / Moderator, opens the review queue.
    suggestionFiled: {
      category: 'staff',
      audience: 'staff',
      mutable: true,
      link: () => '/admin/stores/review',
    },
    reportFiled: {
      category: 'staff',
      audience: 'staff',
      mutable: true,
      params: {reason: 'string'},
      link: () => '/admin/stores/review',
    },
  },
})
