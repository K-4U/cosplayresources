import {expect, test} from './fixtures/mock-mode'

/**
 * The footer (every page except login/signup/...), the slim legal line on pages without app chrome, the language switch
 * and the Privacy settings panel. The embed providers a person allowed are kept in the Users module settings
 * (`embedProviders`, localStorage cache `cosplay-module-settings`).
 */
const SETTINGS_CACHE_KEY = 'cosplay-module-settings'

test.describe('footer', () => {
  test('a guest finds the legal, community and settings links in the footer @smoke', async ({page}) => {
    await page.goto('/')
    const footer = page.getByRole('contentinfo')
    await expect(footer).toBeVisible()

    for (const name of ['Privacy statement', 'Terms & rules', 'Cookies & storage', 'About', 'Add a store', 'Write a tip', 'Contact', 'Report a bug']) {
      await expect(footer.getByRole('link', {name})).toBeVisible()
    }
    await expect(footer.getByRole('link', {name: /Instagram/})).toHaveAttribute('href', 'https://www.instagram.com/cosplayresources.nl/')
    await expect(footer.getByRole('link', {name: /Instagram/})).toHaveAttribute('target', '_blank')
    await expect(footer.getByRole('link', {name: 'Contact'})).toHaveAttribute('href', 'mailto:info@cosplayresources.nl')
    await expect(footer.getByRole('link', {name: /Report a bug/})).toHaveAttribute('href', 'https://github.com/K-4U/cosplayresources/issues/new/choose')
    await expect(footer.getByRole('link', {name: /Report a bug/})).toHaveAttribute('target', '_blank')
    await expect(footer.getByRole('button', {name: 'Privacy settings'})).toBeVisible()
  })

  test('there is no Facebook or TikTok link and no theme switch in the footer', async ({page}) => {
    await page.goto('/')
    const footer = page.getByRole('contentinfo')
    await expect(footer.getByRole('link', {name: /Facebook|TikTok/})).toHaveCount(0)
    await expect(footer.getByRole('switch')).toHaveCount(0)
  })

  test('the legal links open their pages', async ({page}) => {
    await page.goto('/')
    const footer = page.getByRole('contentinfo')

    await footer.getByRole('link', {name: 'Privacy statement'}).click()
    await expect(page).toHaveURL('/privacy')
    await expect(page.getByRole('heading', {level: 1, name: 'Privacy statement'})).toBeVisible()

    await page.getByRole('contentinfo').getByRole('link', {name: 'Cookies & storage'}).click()
    await expect(page).toHaveURL('/cookies')
    await expect(page.getByRole('heading', {level: 1, name: 'Cookies & storage'})).toBeVisible()
  })

  test('the language switch changes the language and says which one is on', async ({page}) => {
    await page.goto('/')
    const footer = page.getByRole('contentinfo')
    const english = footer.getByRole('button', {name: 'English'})
    const dutch = footer.getByRole('button', {name: 'Nederlands'})
    await expect(english).toHaveAttribute('aria-pressed', 'true')
    await expect(dutch).toHaveAttribute('aria-pressed', 'false')

    await dutch.click()
    await expect(dutch).toHaveAttribute('aria-pressed', 'true')
    await expect(footer.getByRole('link', {name: 'Privacyverklaring'})).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('lang', 'nl')
  })

  test('the footer sits at the bottom of a short page', async ({page}) => {
    await page.goto('/403')
    const footer = page.getByRole('contentinfo')
    await expect(footer).toBeVisible()
    const box = await footer.boundingBox()
    const viewport = page.viewportSize()
    expect(box).not.toBeNull()
    expect(Math.round(box!.y + box!.height)).toBeGreaterThanOrEqual(viewport!.height - 1)
  })
})

test.describe('pages without app chrome', () => {
  for (const path of ['/login', '/signup']) {
    test(`${path} has only the slim legal line, opening in a new tab`, async ({page}) => {
      await page.goto(path)
      const footer = page.getByRole('contentinfo')
      await expect(footer.getByRole('link', {name: /Privacy statement/})).toHaveAttribute('target', '_blank')
      await expect(footer.getByRole('link', {name: /Terms & rules/})).toHaveAttribute('target', '_blank')
      // The full footer is not here.
      await expect(footer.getByRole('button', {name: 'Privacy settings'})).toHaveCount(0)
      await expect(footer.getByRole('link', {name: 'Add a store'})).toHaveCount(0)
    })
  }
})

test.describe('Privacy settings', () => {
  test('opens from the footer, names what is kept, and Escape closes it and returns focus', async ({page}) => {
    await page.goto('/')
    const opener = page.getByRole('contentinfo').getByRole('button', {name: 'Privacy settings'})
    await opener.click()

    const dialog = page.getByRole('dialog', {name: 'Privacy settings'})
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('heading', {name: 'Embedded content'})).toBeVisible()
    await expect(dialog.getByRole('checkbox', {name: 'Always load YouTube content'})).not.toBeChecked()

    // Escape works once focus is inside the dialog.
    await expect(dialog.getByRole('button', {name: 'Close'})).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(opener).toBeFocused()
  })

  test('a switch applies at once, is remembered, and can be switched off again', async ({page}) => {
    await page.goto('/')
    await page.getByRole('contentinfo').getByRole('button', {name: 'Privacy settings'}).click()
    const dialog = page.getByRole('dialog', {name: 'Privacy settings'})
    const youtube = dialog.getByRole('checkbox', {name: 'Always load YouTube content'})

    await youtube.setChecked(true)
    await expect(youtube).toBeChecked()
    await expect(dialog.getByRole('status')).toHaveText('YouTube: always load.')
    await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}').User?.embedProviders, SETTINGS_CACHE_KEY)).toEqual(['youtube'])

    await youtube.setChecked(false)
    await expect(dialog.getByRole('status')).toHaveText('YouTube: ask first.')
    await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}').User?.embedProviders, SETTINGS_CACHE_KEY)).toEqual([])
  })

  test('the Cookies & storage page opens the same panel', async ({page}) => {
    await page.goto('/cookies')
    await page.getByRole('main').getByRole('button', {name: 'Privacy settings'}).click()
    await expect(page.getByRole('dialog', {name: 'Privacy settings'})).toBeVisible()
  })

  test('the actions dialog lists it', async ({page}) => {
    await page.goto('/')
    await page.keyboard.press('Control+k')
    await page.getByRole('combobox', {name: 'Search actions'}).fill('privacy')
    await expect(page.getByRole('dialog').getByRole('option', {name: /Privacy settings/})).toBeVisible()
  })
})
