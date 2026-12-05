import type {Page, Request} from '@playwright/test'
import {expect, test} from './fixtures/mock-mode'
import {seedBrowseData, TIPS} from './helpers/browse'

/**
 * Embeds in tips: a video or post link shows a click-to-load placeholder, nothing is requested from the provider until
 * the visitor clicks Load (or switched on "Always load" for it, kept as `embedProviders` in the Users module settings).
 */
const SETTINGS_CACHE_KEY = 'cosplay-module-settings'
const YOUTUBE_URL = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
const YOUTUBE_FRAME = 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'
const PROVIDER_HOSTS = /youtube|youtu\.be|ytimg|googlevideo/i

const EMBED_TIP = {
  ...TIPS[0],
  id: 'tip-embed',
  title: 'Style a wig on video',
  content: [
    'Watch the steps first.',
    '',
    `[Wig styling walkthrough](${YOUTUBE_URL})`,
    '',
    'More background on [this site](https://example.com/wigs) and below.',
    '',
    '<iframe src="https://evil.example/frame"></iframe>',
  ].join('\n'),
}

/** Every request to a provider host, from now on. */
function trackProviderRequests(page: Page): string[] {
  const seen: string[] = []
  page.on('request', (request: Request) => {
    if (PROVIDER_HOSTS.test(new URL(request.url()).hostname)) seen.push(request.url())
  })
  return seen
}

test.beforeEach(async ({page}) => {
  await seedBrowseData(page, {Tip: [EMBED_TIP]})
  // Never the real network: the embed frame is answered locally.
  await page.route('https://www.youtube-nocookie.com/**', route => route.fulfill({status: 200, contentType: 'text/html', body: '<p>stub player</p>'}))
})

const tipBody = (page: Page) => page.getByRole('main')
const placeholderButton = (page: Page) => tipBody(page).getByRole('button', {name: 'Load YouTube content: Wig styling walkthrough'})
const storedProviders = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}').User?.embedProviders, SETTINGS_CACHE_KEY)

test.describe('embeds in a tip', () => {
  test('a YouTube link shows the placeholder and nothing is requested from YouTube @smoke', async ({page}) => {
    const requests = trackProviderRequests(page)
    await page.goto('/tips/tip-embed')

    await expect(placeholderButton(page)).toBeVisible()
    await expect(tipBody(page).getByText('Wig styling walkthrough', {exact: true})).toBeVisible()
    await expect(tipBody(page).getByRole('link', {name: /Open on YouTube/})).toHaveAttribute('href', YOUTUBE_URL)
    await expect(tipBody(page).getByRole('link', {name: 'this site'})).toHaveAttribute('href', 'https://example.com/wigs')

    // No iframe at all: not from the placeholder, and the author's own raw iframe is stripped.
    await expect(page.locator('iframe')).toHaveCount(0)
    await page.waitForLoadState('networkidle')
    expect(requests).toEqual([])
  })

  test('Load shows the video and moves focus to it, only for that embed', async ({page}) => {
    const requests = trackProviderRequests(page)
    await page.goto('/tips/tip-embed')

    const request = page.waitForRequest(url => url.url().startsWith(YOUTUBE_FRAME))
    await placeholderButton(page).click()
    const frame = page.locator('iframe')
    await expect(frame).toHaveAttribute('src', YOUTUBE_FRAME)
    await expect(frame).toHaveAccessibleName('Wig styling walkthrough')
    await expect(frame).toBeFocused()
    await expect(tipBody(page).getByRole('status')).toHaveText('YouTube content loaded.')
    await request
    expect(requests.some(url => url.startsWith(YOUTUBE_FRAME))).toBe(true)

    // One click is not a standing choice.
    expect(await storedProviders(page)).toBeFalsy()
  })

  test('Always load from the placeholder loads the video and is stored for the provider', async ({page}) => {
    await page.goto('/tips/tip-embed')
    await expect(placeholderButton(page)).toBeVisible()

    await tipBody(page).getByRole('checkbox', {name: 'Always load YouTube content'}).click() // not .check(): ticking it replaces the checkbox by the video
    await expect(page.locator('iframe')).toHaveAttribute('src', YOUTUBE_FRAME)
    await expect.poll(() => storedProviders(page)).toEqual(['youtube'])
  })

  test('a provider switched on in Privacy settings loads without a click, and switching it off asks again', async ({page}) => {
    // The mock-mode fixture rewrites the settings cache on every page load, so the stored choice is added after it.
    await page.addInitScript((key) => {
      const cache = JSON.parse(localStorage.getItem(key) ?? '{}')
      cache.User = {...cache.User, embedProviders: ['youtube']}
      localStorage.setItem(key, JSON.stringify(cache))
    }, SETTINGS_CACHE_KEY)
    await page.goto('/tips/tip-embed')
    await expect(page.locator('iframe')).toHaveAttribute('src', YOUTUBE_FRAME)
    await expect(placeholderButton(page)).toHaveCount(0)

    await page.getByRole('contentinfo').getByRole('button', {name: 'Privacy settings'}).click()
    const dialog = page.getByRole('dialog', {name: 'Privacy settings'})
    const youtube = dialog.getByRole('checkbox', {name: 'Always load YouTube content'})
    await expect(youtube).toBeChecked()
    await youtube.setChecked(false)
    await expect.poll(() => storedProviders(page)).toEqual([])
    await page.keyboard.press('Escape')
    await expect(placeholderButton(page)).toBeVisible()
    await expect(page.locator('iframe')).toHaveCount(0)
  })

  test('the placeholder opens Privacy settings', async ({page}) => {
    await page.goto('/tips/tip-embed')
    await tipBody(page).getByRole('button', {name: 'Privacy settings'}).click()
    await expect(page.getByRole('dialog', {name: 'Privacy settings'})).toBeVisible()
  })
})
