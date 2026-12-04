import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import type {Page} from '@playwright/test'

/**
 * Makes a page render the SAME pixels on every run and on every machine: the screenshot and layout specs depend on it.
 * Everything that varies is pinned or served locally:
 *   - time          Date is fixed (relative dates, "x ago", mock timestamps)
 *   - motion        prefers-reduced-motion, so the featured carousel does not rotate on its own
 *   - icons         bundled in the app (src/plugins/icons.generated.ts), nothing is fetched
 *   - fonts         Fraunces and Work Sans are self-hosted (src/styles/fonts.css), so they load from the build itself
 *   - CDN assets    the markdown editor loads nothing from unpkg any more; profile pictures come from /public
 *   - favicons      store favicons (the seeded `https://favicons.test/...`) are answered with one local picture
 * Nothing here touches the real network.
 */

export const FIXED_NOW = new Date('2026-03-15T12:00:00.000Z')

const AVATAR_SVG = () => readFileSync(resolve(import.meta.dirname, '../../../public/avatars/they-them.svg'))

const FAVICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#A8553A"/><circle cx="16" cy="16" r="7" fill="#F5EFE6"/></svg>'

export async function makeRenderingDeterministic(page: Page) {
  await page.clock.setFixedTime(FIXED_NOW)
  await page.emulateMedia({reducedMotion: 'reduce', colorScheme: 'light'})

  await page.route('https://favicons.test/**', (route) => route.fulfill({status: 200, contentType: 'image/svg+xml', body: FAVICON_SVG}))
  // Profile pictures live on the CDN host (real one locally, a stub host in CI): serve one local picture for all of them.
  await page.route('**/profile-pics/**', (route) => route.fulfill({status: 200, contentType: 'image/svg+xml', body: AVATAR_SVG()}))
}
