import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import type {Page} from '@playwright/test'
import {expect, test} from './fixtures/mock-mode'
import {CORE_PAGES, waitUntilSettled} from './helpers/corePages'
import {openAs, seedBrowseData} from './helpers/browse'
import type {Persona} from './helpers/personas'

/**
 * PRIVACY GUARD: a visitor's browser may only talk to the site itself. Every request to another host tells that host
 * the visitor's IP address and which page they are on, and the privacy statement promises there is no such third party
 * (fonts are self-hosted, icons are bundled: src/plugins/icons.generated.ts, no api.iconify.design).
 *
 * Every request is recorded (also the ones the shared fixture answers locally, since those would leave the browser
 * in production) while a guest and a member open the main pages. A new CDN, font, analytics or icon host fails here.
 *
 * Mock mode has no real backend: Cognito, AppSync and S3 are replaced by the in-memory mock (src/testing/e2e-mock),
 * so they never show up as requests. In production those AWS endpoints, and the CloudFront CDN, are first-party; add
 * them to a mock-mode test only when the mock starts making real requests to them.
 */

/** Hosts that may be contacted besides the app's own origin, each with the reason it is allowed. Keep it empty if you can. */
const cdnDomain: string = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../amplify_outputs.json'), 'utf8')).custom?.cdnDomain ?? ''

const ALLOWED_THIRD_PARTY_HOSTS: Record<string, string> = {
  [cdnDomain]: 'the CloudFront CDN (profile pictures, featured photos): first-party; the host the build was made with (a stub in CI)',
  'challenges.cloudflare.com': 'Cloudflare Turnstile, the sign-up CAPTCHA: a processor the privacy statement has to name',
  'favicons.test': 'KNOWN ISSUE (KNOWN_ISSUES.md): a store favicon is hotlinked from the store\'s own site, a seeded stub host here',
}

/** Hosts of every request the page makes while `visit` runs (data: and blob: never leave the browser). */
async function hostsContacted(page: Page, visit: () => Promise<void>) {
  const urls: string[] = []
  page.on('request', (request) => urls.push(request.url()))
  await visit()
  return urls.filter((url) => /^https?:/.test(url))
}

const PAGES: {name: string; path: string; persona: Persona; ready?: (page: Page) => ReturnType<Page['locator']>}[] = [
  ...CORE_PAGES,
  {name: 'search', path: '/search?q=foam', persona: 'guest', ready: (p) => p.getByRole('searchbox', {name: 'Search the site'})},
  {name: 'preferences', path: '/preferences', persona: 'user', ready: (p) => p.getByRole('heading', {level: 1})},
  {name: 'add-store', path: '/stores/add', persona: 'user', ready: (p) => p.getByRole('heading', {level: 1})},
]

test.beforeEach(async ({page}) => {
  await seedBrowseData(page)
})

for (const persona of ['guest', 'user'] as const) {
  test(`${persona}: no request leaves the site`, async ({page, baseURL}) => {
    const own = new URL(baseURL!).host
    const allowed = new Set([own, ...Object.keys(ALLOWED_THIRD_PARTY_HOSTS)])
    const outsiders = new Map<string, string>() // url -> page it was requested on

    // A member is sent away from the login and signup pages, so those are guest-only.
    for (const core of PAGES.filter((p) => (persona === 'guest' ? p.persona === 'guest' : !['login', 'signup'].includes(p.name)))) {
      const urls = await hostsContacted(page, async () => {
        await openAs(page, persona, core.path)
        await waitUntilSettled(page, (core.ready ?? ((p: Page) => p.getByRole('heading', {level: 1})))(page))
      })
      for (const url of urls) if (!allowed.has(new URL(url).host)) outsiders.set(url, core.name)
      page.removeAllListeners('request')
    }

    expect([...outsiders].map(([url, from]) => `${from}: ${url}`), 'requests to a host other than the site itself').toEqual([])
  })
}

test('member: the markdown editor loads nothing from another host', async ({page, baseURL}) => {
  const urls: string[] = []
  page.on('request', (request) => urls.push(request.url()))
  await openAs(page, 'user', '/tips/add')
  await page.getByRole('button', {name: /Go straight to editor/}).click()
  await expect(page.getByRole('textbox', {name: /./}).first()).toBeVisible()
  await page.waitForLoadState('networkidle')
  const own = new URL(baseURL!).host
  expect(urls.filter((url) => /^https?:/.test(url) && new URL(url).host !== own && !(new URL(url).host in ALLOWED_THIRD_PARTY_HOSTS))).toEqual([])
})

test('every icon renders without asking an icon API (flags, iDEAL and PayPal included)', async ({page}) => {
  await openAs(page, 'guest', '/stores')
  await waitUntilSettled(page, page.getByText('Foam Depot').first())
  const blank = await page.evaluate(() =>
    [...document.querySelectorAll('.v-icon')].filter((icon) => !icon.querySelector('svg path, svg g, svg circle, svg rect')).length,
  )
  const total = await page.locator('.v-icon').count()
  expect(total).toBeGreaterThan(5)
  expect(blank, `${blank} of ${total} icons are empty`).toBe(0)
})
