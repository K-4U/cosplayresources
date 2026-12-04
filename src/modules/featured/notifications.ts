import {defineNotifications} from '../notifications/declarations'

/**
 * What the Featured module notifies about (producer: the engagement-notifier Lambda, fed by the FeaturedCosplay table
 * stream). PURE TypeScript. Module key: `FeaturedModule` ('Featured').
 * `role` is how the person is credited: a member who is both cosplayer and photographer gets ONE notification (`both`).
 * The featured photos only show on the home page, so that is where it opens.
 */
export default defineNotifications({
  module: 'Featured',
  types: {
    featured: {
      category: 'engagement',
      audience: 'user',
      mutable: true,
      params: {role: 'string'},
      link: () => '/',
    },
  },
})
