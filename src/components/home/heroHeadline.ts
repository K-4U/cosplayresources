/** The headlines of the guest home page, by their key under `home.hero.headlines`. Add one here and in every locale file. */
const HERO_HEADLINES = ['elevate', 'build', 'everything', 'idea'] as const

/** Drawn once per page load, so the headline stays the same while browsing the site. */
export const heroHeadline = HERO_HEADLINES[Math.floor(Math.random() * HERO_HEADLINES.length)]
