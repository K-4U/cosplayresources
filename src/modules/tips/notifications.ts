import {defineNotifications} from '../notifications/declarations'

/**
 * What the Tips module notifies about (producer: the engagement-notifier Lambda, fed by the Vote and TipFavourite table
 * streams). PURE TypeScript, see `src/modules/notifications/declarations.ts`. Module key: `TipModule` ('Tip').
 * Milestones only (ladders: `src/modules/notifications/milestones.ts`); a downvote never notifies, a favourite is
 * counted, never named (favourites are private to the person who made them).
 */
export default defineNotifications({
  module: 'Tip',
  types: {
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
