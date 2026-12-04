import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import type {Page} from '@playwright/test'

/**
 * Makes a page render the SAME pixels on every run and on every machine: the screenshot and layout specs depend on it.
 * Everything that varies is pinned or served locally:
 *   - time          Date is fixed (relative dates, "x ago", mock timestamps)
 *   - motion        prefers-reduced-motion, so the featured carousel does not rotate on its own
 *   - icons         api.iconify.design is answered from the installed @iconify-json/mdi set (other sets: empty)
 *   - fonts         Fraunces and Work Sans are self-hosted (src/styles/fonts.css), so they load from the build itself
 *   - CDN assets    markdown-editor scripts (unpkg) are answered empty; profile pictures come from /public
 *   - favicons      store favicons (the seeded `https://favicons.test/...`) are answered with one local picture
 * Nothing here touches the real network.
 */

export const FIXED_NOW = new Date('2026-03-15T12:00:00.000Z')

type IconSet = {icons: Record<string, Record<string, unknown>>; aliases?: Record<string, Record<string, unknown> & {parent: string}>; width?: number; height?: number}
let mdi: IconSet | undefined
const mdiSet = (): IconSet => (mdi ??= JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../node_modules/@iconify-json/mdi/icons.json'), 'utf8')))

const AVATAR_SVG = () => readFileSync(resolve(import.meta.dirname, '../../../public/avatars/they-them.svg'))

const FAVICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#A8553A"/><circle cx="16" cy="16" r="7" fill="#F5EFE6"/></svg>'

function iconifyResponse(prefix: string, names: string[]) {
  if (prefix !== 'mdi') return {prefix, icons: {}, not_found: names} // other sets are not installed: icons stay blank, deterministically
  const set = mdiSet()
  const icons: Record<string, unknown> = {}
  const notFound: string[] = []
  for (const name of names) {
    const direct = set.icons[name]
    const alias = set.aliases?.[name]
    if (direct) icons[name] = direct
    else if (alias && set.icons[alias.parent]) icons[name] = {...set.icons[alias.parent], ...alias}
    else notFound.push(name)
  }
  return {prefix, icons, width: set.width ?? 24, height: set.height ?? 24, ...(notFound.length ? {not_found: notFound} : {})}
}

export async function makeRenderingDeterministic(page: Page) {
  await page.clock.setFixedTime(FIXED_NOW)
  await page.emulateMedia({reducedMotion: 'reduce', colorScheme: 'light'})

  await page.route(/^https:\/\/api[0-9]*\.iconify\.design\//, (route) => {
    const url = new URL(route.request().url())
    const prefix = url.pathname.replace(/^\//, '').replace(/\.json$/, '')
    const names = (url.searchParams.get('icons') ?? '').split(',').filter(Boolean)
    return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(iconifyResponse(prefix, names))})
  })
  await page.route('https://unpkg.com/**', (route) =>
    route.fulfill({status: 200, contentType: route.request().url().endsWith('.css') ? 'text/css' : 'application/javascript', body: ''}),
  )
  await page.route('https://favicons.test/**', (route) => route.fulfill({status: 200, contentType: 'image/svg+xml', body: FAVICON_SVG}))
  // Profile pictures live on the CDN host (real one locally, a stub host in CI): serve one local picture for all of them.
  await page.route('**/profile-pics/**', (route) => route.fulfill({status: 200, contentType: 'image/svg+xml', body: AVATAR_SVG()}))
}
