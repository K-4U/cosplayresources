import type {Locator, Page} from '@playwright/test'
import {expect, test} from './fixtures/mock-mode'
import {seedBrowseData} from './helpers/browse'
import {signInAsPersona, type Persona} from './helpers/personas'

/**
 * Preferences (/preferences, signed-in only): a vertical tab list, one tab and URL per module (General = Users, Tips & Tricks,
 * Stores, ...). From md up /preferences opens the first tab.
 * Every change auto-saves: localStorage cache (`cosplay-module-settings`), a "Preferences saved" toast and the
 * module's `ModuleSettings` row in the mock backend.
 *
 * "Survives a reload": a reload wipes the in-memory mock, and the shared fixture re-seeds localStorage on every page
 * load, so a plain `page.reload()` would always show the defaults. `reloadKeepingStorage` hands the browser storage and
 * the backend rows the app wrote over to the next load, like a real browser and backend would keep them.
 */

const SETTINGS_CACHE_KEY = 'cosplay-module-settings'
const HANDOVER_KEY = 'e2e-preferences-handover'

test.beforeEach(async ({page}) => {
  await seedBrowseData(page)
  // Registered after the fixture's own init script, so it runs after the fixture re-seeded the defaults.
  await page.addInitScript(({handoverKey, cacheKey}) => {
    const raw = sessionStorage.getItem(handoverKey)
    if (!raw) return
    sessionStorage.removeItem(handoverKey)
    const {cache, rows} = JSON.parse(raw) as {cache: string | null; rows: unknown[]}
    if (cache) localStorage.setItem(cacheKey, cache)
    const seed = window.__E2E_MOCK_SEED__ ?? {}
    window.__E2E_MOCK_SEED__ = {...seed, recordsByModel: {...seed.recordsByModel, ModuleSettings: rows as never}}
  }, {handoverKey: HANDOVER_KEY, cacheKey: SETTINGS_CACHE_KEY})
})

async function openPreferencesAs(page: Page, persona: Persona, tab = 'general') {
  await page.goto('/')
  await signInAsPersona(page, persona)
  await page.goto(`/preferences/${tab}`)
  await expect(page.getByRole('heading', {level: 1, name: 'Preferences'})).toBeVisible()
}

/** The open tab's panel, found by its name. */
const card = (page: Page, title: string): Locator => page.getByRole('region', {name: title, exact: true})

/** Opens a tab through the tab list (a `goto` would reset the preferences the fixture seeds). */
async function openTab(page: Page, title: string) {
  await page.getByRole('navigation', {name: 'Preferences sections'}).getByRole('link', {name: title, exact: true}).click()
  await expect(page.getByRole('region', {name: title, exact: true})).toBeVisible()
}

/** The values the app stored in the browser for one module (`User`, `Tip`, `Store`). */
async function cachedSettings(page: Page, moduleKey: string) {
  return page.evaluate(({cacheKey, moduleKey}) => {
    const cache = JSON.parse(localStorage.getItem(cacheKey) ?? '{}') as Record<string, Record<string, unknown>>
    return cache[moduleKey] ?? {}
  }, {cacheKey: SETTINGS_CACHE_KEY, moduleKey})
}

/** The values saved in the mock backend (`ModuleSettings` row) for one module of one user. */
async function savedRow(page: Page, moduleKey: string) {
  return page.evaluate((moduleKey) => {
    const rows = (window.__E2E_MOCK__!.getState().data.recordsByModel.ModuleSettings ?? []) as Array<Record<string, unknown>>
    const userId = window.__E2E_MOCK__!.getState().auth.currentUserId
    const row = rows.find((r) => r.userId === userId && r.moduleKey === moduleKey)
    return row ? (JSON.parse(String(row.values)) as Record<string, unknown>) : null
  }, moduleKey)
}

async function reloadKeepingStorage(page: Page) {
  await page.evaluate(({handoverKey, cacheKey}) => {
    const rows = window.__E2E_MOCK__!.getState().data.recordsByModel.ModuleSettings ?? []
    sessionStorage.setItem(handoverKey, JSON.stringify({cache: localStorage.getItem(cacheKey), rows}))
  }, {handoverKey: HANDOVER_KEY, cacheKey: SETTINGS_CACHE_KEY})
  await page.reload()
}

const darkSwitch = (page: Page) => page.getByRole('switch', {name: 'Dark Mode'})

const TIP = {
  prime: 'Prime EVA foam before painting',
  worbla: 'Sculpt Worbla armour details',
  wig: 'Style a lace front wig',
  wigpaint: 'Weather a wig with acrylic paint',
}
const TIPS_NEWEST_FIRST = [TIP.wigpaint, TIP.wig, TIP.worbla, TIP.prime]
const TIPS_TITLE_A_Z = [TIP.prime, TIP.worbla, TIP.wig, TIP.wigpaint]

async function listedTips(page: Page): Promise<string[]> {
  const known = Object.values(TIP)
  const texts = await page.getByRole('region', {name: 'Tip results'}).getByRole('link')
    .evaluateAll((links) => links.map((link) => link.textContent ?? ''))
  return texts.filter((text) => text.trim() !== '').map((text) => known.find((title) => text.includes(title)) ?? `?? ${text.slice(0, 40)}`)
}

async function expectTipOrder(page: Page, titles: string[]) {
  await expect.poll(() => listedTips(page), {message: 'tips shown'}).toEqual(titles)
}

/** Opens the Tips list through the navigation (a `goto` would reset the preferences the fixture seeds). */
async function openTipsInApp(page: Page) {
  await page.getByRole('link', {name: 'Tips & Tricks', exact: true}).first().click()
  await expect(page).toHaveURL(/\/tips$/)
}

async function chooseSortOrder(page: Page, within: Locator, option: string) {
  await within.getByRole('combobox', {name: / order$/}).press('ArrowDown')
  await page.getByRole('option', {name: option}).click()
}

test.describe('preferences page: who may open it', () => {
  test('/preferences and an unknown tab show the first tab', async ({page}) => {
    await page.goto('/')
    await signInAsPersona(page, 'user')
    for (const path of ['/preferences', '/preferences/nope']) {
      await page.goto(path)
      await expect(page.getByRole('region', {name: 'General', exact: true})).toBeVisible()
    }
  })

  test('on a phone /preferences shows the tab list, a tab opens its panel and back returns', async ({page}) => {
    await page.setViewportSize({width: 390, height: 800})
    await page.goto('/')
    await signInAsPersona(page, 'user')
    await page.goto('/preferences')
    await expect(page).toHaveURL('/preferences')
    await expect(page.getByRole('region', {name: 'General', exact: true})).toHaveCount(0)
    await page.getByRole('navigation', {name: 'Preferences sections'}).getByRole('link', {name: 'General', exact: true}).click()
    await expect(page).toHaveURL('/preferences/general')
    await expect(page.getByRole('navigation', {name: 'Preferences sections'})).toHaveCount(0)
    await page.getByRole('link', {name: 'All preferences'}).click()
    await expect(page).toHaveURL('/preferences')
  })

  test('a guest is sent to the login page with a redirect back to /preferences @smoke', async ({page}) => {
    await page.goto('/preferences')

    await expect(page).toHaveURL(/\/login\?redirect=\/preferences/)
    await expect(page.getByRole('heading', {level: 1, name: 'Preferences'})).toHaveCount(0)
  })

  test('someone who signed out is sent to the login page too', async ({page}) => {
    await page.goto('/')
    await signInAsPersona(page, 'user')
    await signInAsPersona(page, 'guest')

    await page.goto('/preferences')

    await expect(page).toHaveURL(/\/login\?redirect=\/preferences/)
  })

  const members: Persona[] = ['user', 'user2', 'moderator', 'admin']
  for (const persona of members) {
    test(`${persona} sees a tab for General, Tips and Stores and opens each`, async ({page}) => {
      await openPreferencesAs(page, persona)

      const tabList = page.getByRole('navigation', {name: 'Preferences sections'})
      for (const title of ['General', 'Sign-in & security', 'Tips & Tricks', 'Stores']) {
        await expect(tabList.getByRole('link', {name: title, exact: true})).toBeVisible()
      }
      await expect(tabList.getByRole('link', {name: 'General', exact: true})).toHaveAttribute('aria-current', 'page')
      // The General tab holds the app-wide settings.
      const general = card(page, 'General')
      for (const group of ['Appearance', 'Language', 'Default Page']) {
        await expect(general.getByRole('heading', {level: 3, name: group})).toBeVisible()
      }
      // The group heading names the select; the select must not repeat it as a second visible label.
      await expect(general.getByRole('combobox', {name: 'Language'})).toBeVisible()
      await expect(general.getByText('Language', {exact: true})).toHaveCount(1)
      // Tips and Stores each hold their own view preferences, so the tabs are not mixed up.
      await openTab(page, 'Tips & Tricks')
      await expect(page).toHaveURL('/preferences/tips')
      for (const group of ['Tips layout', 'Tips order']) {
        await expect(card(page, 'Tips & Tricks').getByRole('heading', {level: 3, name: group})).toBeVisible()
      }
      await openTab(page, 'Stores')
      await expect(page).toHaveURL('/preferences/stores')
      for (const group of ['Stores layout', 'Stores order']) {
        await expect(card(page, 'Stores').getByRole('heading', {level: 3, name: group})).toBeVisible()
      }
    })
  }
})

test.describe('preferences page: appearance', () => {
  test('choosing Dark applies the dark theme, saves it and shows a toast', async ({page}) => {
    await openPreferencesAs(page, 'user2')
    await expect(darkSwitch(page)).toHaveAttribute('aria-checked', 'false')

    await card(page, 'General').getByRole('radio', {name: 'Dark'}).click()

    await expect(card(page, 'General').getByRole('radio', {name: 'Dark'})).toHaveAttribute('aria-checked', 'true')
    await expect(darkSwitch(page)).toHaveAttribute('aria-checked', 'true')
    await expect(page.locator('html')).toHaveClass(/theme-dark/)
    // Vuetify's own theme, not just the app's marker class: components colour themselves from this.
    await expect(page.locator('.v-application')).toHaveClass(/v-theme--dark/)
    await expect(page.getByText('Preferences saved')).toBeVisible()
    await expect.poll(() => cachedSettings(page, 'User')).toMatchObject({themeMode: 'dark'})
    await expect.poll(() => savedRow(page, 'User')).toMatchObject({themeMode: 'dark'})
  })

  test('the dark theme survives a reload', async ({page}) => {
    await openPreferencesAs(page, 'user2')
    await card(page, 'General').getByRole('radio', {name: 'Dark'}).click()
    await expect.poll(() => savedRow(page, 'User')).toMatchObject({themeMode: 'dark'})

    await reloadKeepingStorage(page)

    await expect(page.getByRole('heading', {level: 1, name: 'Preferences'})).toBeVisible()
    await expect(card(page, 'General').getByRole('radio', {name: 'Dark'})).toHaveAttribute('aria-checked', 'true')
    await expect(darkSwitch(page)).toHaveAttribute('aria-checked', 'true')
    await expect(page.locator('html')).toHaveClass(/theme-dark/)
    // Vuetify's own theme, not just the app's marker class: components colour themselves from this.
    await expect(page.locator('.v-application')).toHaveClass(/v-theme--dark/)
  })

  test('the Dark Mode switch in the navigation changes the same preference', async ({page}) => {
    await openPreferencesAs(page, 'user2')

    await darkSwitch(page).click()

    await expect(card(page, 'General').getByRole('radio', {name: 'Dark'})).toHaveAttribute('aria-checked', 'true')
    await expect.poll(() => savedRow(page, 'User')).toMatchObject({themeMode: 'dark'})
  })
})

test.describe('preferences page: tips view preferences', () => {
  test('the sort order is saved, used by the Tips list and survives a reload', async ({page}) => {
    await openPreferencesAs(page, 'user2', 'tips')

    await chooseSortOrder(page, card(page, 'Tips & Tricks'), 'Title A–Z')

    await expect(card(page, 'Tips & Tricks').getByRole('combobox', {name: / order$/})).toHaveValue('Title A–Z')
    await expect.poll(() => cachedSettings(page, 'Tip')).toMatchObject({sortBy: 'title-asc'})
    await expect.poll(() => savedRow(page, 'Tip')).toMatchObject({sortBy: 'title-asc'})
    // The Stores tab is not touched by the Tips setting.
    await openTab(page, 'Stores')
    await expect(card(page, 'Stores').getByRole('combobox', {name: / order$/})).toHaveValue('Newest')

    await openTipsInApp(page)
    await expectTipOrder(page, TIPS_TITLE_A_Z)

    await reloadKeepingStorage(page)

    await expect(page).toHaveURL(/\/tips$/)
    await expectTipOrder(page, TIPS_TITLE_A_Z)
  })

  test('the list view is saved, used by the Tips list and survives a reload', async ({page}) => {
    await openPreferencesAs(page, 'user2', 'tips')

    await card(page, 'Tips & Tricks').getByRole('radio', {name: /^List/}).click()

    await expect(card(page, 'Tips & Tricks').getByRole('radio', {name: /^List/})).toHaveAttribute('aria-checked', 'true')
    await expect.poll(() => savedRow(page, 'Tip')).toMatchObject({viewMode: 'list'})
    await openTab(page, 'Stores')
    await expect(card(page, 'Stores').getByRole('radio', {name: /^Grid/})).toHaveAttribute('aria-checked', 'true')

    await openTipsInApp(page)
    // Only the list layout has a "Read More" button per tip.
    await expect(page.getByRole('button', {name: 'Read More'})).toHaveCount(4)

    await reloadKeepingStorage(page)

    await expect(page.getByRole('button', {name: 'Read More'})).toHaveCount(4)
  })

  test('without a change the Tips list keeps the defaults', async ({page}) => {
    await openPreferencesAs(page, 'user2')
    await openTipsInApp(page)

    await expectTipOrder(page, TIPS_NEWEST_FIRST)
    await expect(page.getByRole('button', {name: 'Read More'})).toHaveCount(0)
  })
})

test.describe('preferences page: tip creation wizard', () => {
  const mayCreateTips: Persona[] = ['user', 'user2', 'moderator', 'admin']
  for (const persona of mayCreateTips) {
    test(`${persona} can create tips and sees the Creation wizard switch`, async ({page}) => {
      await openPreferencesAs(page, persona, 'tips')

      await expect(card(page, 'Tips & Tricks').getByRole('heading', {level: 3, name: 'Creating tips'})).toBeVisible()
      const wizard = card(page, 'Tips & Tricks').getByRole('switch', {name: 'Creation wizard'})
      await expect(wizard).toBeVisible()
      await expect(wizard).toBeChecked()
    })
  }

  test('turning the wizard off is saved and /tips/add opens the editor directly', async ({page}) => {
    await openPreferencesAs(page, 'user2', 'tips')

    await card(page, 'Tips & Tricks').getByRole('switch', {name: 'Creation wizard'}).click()

    await expect(card(page, 'Tips & Tricks').getByRole('switch', {name: 'Creation wizard'})).not.toBeChecked()
    await expect.poll(() => savedRow(page, 'Tip')).toMatchObject({wizardDisabled: true})

    await reloadKeepingStorage(page)
    await expect(card(page, 'Tips & Tricks').getByRole('switch', {name: 'Creation wizard'})).not.toBeChecked()

    await page.getByRole('link', {name: 'Tips & Tricks', exact: true}).first().click()
    await page.getByRole('link', {name: 'Add Tip'}).first().click()
    await expect(page).toHaveURL(/\/tips\/add$/)
    await expect(page.getByRole('textbox', {name: 'What problem are you solving?'})).toBeVisible()
    await expect(page.getByRole('button', {name: /Go straight to editor/})).toHaveCount(0)
  })
})
