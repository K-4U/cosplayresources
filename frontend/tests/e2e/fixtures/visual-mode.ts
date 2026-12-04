import {test as base, expect} from './mock-mode'
import {fixRandom} from '../helpers/featured'
import {makeRenderingDeterministic} from '../helpers/hermetic'

/** `mock-mode` plus deterministic rendering (fixed clock, reduced motion, local icons, no font/CDN fetches). */
export const test = base.extend({
  page: async ({page}, use) => {
    await makeRenderingDeterministic(page)
    await fixRandom(page, 0) // the home carousel starts at a random slide
    await use(page)
  },
})

export {expect}
