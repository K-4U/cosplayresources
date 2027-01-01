import {expect, test} from './fixtures/mock-mode'
import type {Page} from '@playwright/test'
import {OWNER, storeCard} from './helpers/contributeStores'
import {seed} from './helpers/contributeTips'
import {signInAsPersona, type Persona} from './helpers/personas'
import {mockRows, shop, shopRow, store} from './helpers/storeLocations'

/**
 * "Near me" on the stores list. The visitor's position lives in memory only: typed postcode (looked up in a table that
 * ships with the page) or the browser's geolocation; it must leave no trace in storage, URL or requests, and a reload
 * forgets it. Public feature: guests and members alike.
 *
 * The seeded shops sit at known distances from postcode area 3511 (centre of Utrecht):
 *   Stoffenparadijs: Utrecht < 1 km (and Groningen, far)   Amersfoort Atelier: 17 km   Amsterdam Naaihoek: 35 km
 *   De Pruikenwinkel: Arnhem 55 km + Zwolle 80 km (out of every radius)   Webwinkel Een: no shops at all
 */

const CHAIN = 'Stoffenparadijs'
const ATELIER = 'Amersfoort Atelier'
const NAAIHOEK = 'Amsterdam Naaihoek'
const WIGS = 'De Pruikenwinkel'
const WEBSHOP = 'Webwinkel Een'

async function seedNearMe(page: Page) {
  await seed(page, {
    Store: [
      store('store-chain', CHAIN, OWNER.admin, 'https://example.com/stoffenparadijs'),
      store('store-atelier', ATELIER, OWNER.admin, 'https://example.com/atelier'),
      store('store-naai', NAAIHOEK, OWNER.admin),
      store('store-wigs', WIGS, OWNER.admin, 'https://example.com/pruiken'),
      store('store-web', WEBSHOP, OWNER.admin, 'https://example.com/web'),
    ],
    Location: [
      shop('loc-groningen', 'store-chain', 'groningen', 22),
      shop('loc-utrecht', 'store-chain', 'utrecht', 12),
      shop('loc-amersfoort', 'store-atelier', 'amersfoort', 5),
      shop('loc-amsterdam', 'store-naai', 'amsterdam', 40),
      shop('loc-arnhem', 'store-wigs', 'arnhem', 17),
      shop('loc-zwolle', 'store-wigs', 'zwolle', 5),
    ],
  })
}

const where = (page: Page) => page.getByRole('group', {name: 'Where to buy'})
/** Near me is part of "Physical store": it shows up once that is ticked. */
const tickShops = (page: Page) => where(page).getByLabel('Physical store').check()
const facet = (page: Page) => page.getByRole('group', {name: 'Near me'})
const postcodeField = (page: Page) => facet(page).getByRole('textbox', {name: 'Your postcode'})
const results = (page: Page) => page.getByRole('region', {name: 'Store results'})
const chip = (page: Page) => page.getByRole('group', {name: 'Active filters'}).getByText('Within 25 km')

async function openStores(page: Page, persona: Persona = 'guest') {
  if (persona !== 'guest') await signInAsPersona(page, persona)
  await page.goto('/stores')
  await expect(page.getByRole('heading', {level: 1, name: 'Stores'})).toBeVisible()
  await expect(storeCard(page, CHAIN)).toBeVisible()
}

async function nearPostcode(page: Page, postcode: string) {
  await tickShops(page)
  await postcodeField(page).fill(postcode)
  await facet(page).getByRole('button', {name: 'Go'}).click()
}

/** The names of the stores in the result list, top to bottom. */
const shownStores = (page: Page) => results(page).getByRole('heading', {level: 3}).allTextContents()

test.describe('near me with a typed postcode', () => {
  test.beforeEach(async ({page}) => {
    await seedNearMe(page)
  })

  test('keeps the stores with a shop in range, nearest first, with the distance', async ({page}) => {
    await openStores(page)
    // Before: every store, a chain says how many shops it has.
    await expect(storeCard(page, WEBSHOP)).toBeVisible()
    await expect(storeCard(page, CHAIN)).toContainText('2 shops')

    await nearPostcode(page, '3511 AB')

    await expect(chip(page)).toBeVisible()
    await expect(storeCard(page, CHAIN)).toContainText('Utrecht · under 1 km')
    await expect(storeCard(page, ATELIER)).toContainText('Amersfoort · 17 km')
    // Out of range, and a webshop has no shop to be near.
    await expect(storeCard(page, NAAIHOEK)).toHaveCount(0)
    await expect(storeCard(page, WIGS)).toHaveCount(0)
    await expect(storeCard(page, WEBSHOP)).toHaveCount(0)
    await expect(page.getByText('Showing 2 stores')).toBeVisible()
    expect(await shownStores(page)).toEqual([CHAIN, ATELIER])
  })

  test('a wider radius lets more stores in, a narrower one fewer', async ({page}) => {
    await openStores(page)
    await nearPostcode(page, '3511')
    await expect(page.getByText('Showing 2 stores')).toBeVisible()

    await facet(page).getByText('50 km', {exact: true}).click()
    await expect(page.getByText('Showing 3 stores')).toBeVisible()
    await expect(storeCard(page, NAAIHOEK)).toContainText('Amsterdam · 35 km')
    expect(await shownStores(page)).toEqual([CHAIN, ATELIER, NAAIHOEK])
    await expect(page.getByRole('group', {name: 'Active filters'}).getByText('Within 50 km')).toBeVisible()
    // 55 km away is still too far for the widest choice.
    await expect(storeCard(page, WIGS)).toHaveCount(0)

    await facet(page).getByText('10 km', {exact: true}).click()
    await expect(page.getByText('Showing 1 stores')).toBeVisible()
    await expect(storeCard(page, ATELIER)).toHaveCount(0)
    expect(await shownStores(page)).toEqual([CHAIN])
  })

  test('"Stop" brings every store back', async ({page}) => {
    await openStores(page)
    await nearPostcode(page, '3511 AB')
    await expect(storeCard(page, WEBSHOP)).toHaveCount(0)

    await facet(page).getByRole('button', {name: 'Stop'}).click()

    // The distance is gone, "Physical store" stays: the stores out of range are back, the webshop is not.
    await expect(storeCard(page, WEBSHOP)).toHaveCount(0)
    await expect(storeCard(page, WIGS)).toBeVisible()
    await expect(chip(page)).toHaveCount(0)
    await expect(postcodeField(page)).toBeVisible()
    await expect(storeCard(page, CHAIN)).not.toContainText('under 1 km')
  })

  test('removing the "Within 25 km" chip stops near me too', async ({page}) => {
    await openStores(page)
    await nearPostcode(page, '3511 AB')
    await expect(chip(page)).toBeVisible()

    await page.getByRole('group', {name: 'Active filters'}).locator('.v-chip').filter({hasText: 'Within 25 km'}).getByRole('button', {name: 'Close'}).click()

    await expect(chip(page)).toHaveCount(0)
    await expect(storeCard(page, WIGS)).toBeVisible()
    await expect(postcodeField(page)).toBeVisible()
  })

  test('"Clear all filters" stops near me too', async ({page}) => {
    await openStores(page)
    await nearPostcode(page, '3511 AB')
    await expect(chip(page)).toBeVisible()

    await page.getByRole('button', {name: 'Clear all filters'}).first().click()

    await expect(chip(page)).toHaveCount(0)
    await expect(storeCard(page, WEBSHOP)).toBeVisible()
  })

  test('the sort select offers "Nearest" while near me is on', async ({page}) => {
    await openStores(page)
    await nearPostcode(page, '3511 AB')

    await expect(page.getByRole('combobox', {name: 'Sort by'})).toHaveValue('Nearest')
  })

  test('a postcode area with no shop in range gives an empty list, not an error', async ({page}) => {
    await openStores(page)

    await nearPostcode(page, '6211 CK')

    await expect(page.getByText('No stores within 25 km')).toBeVisible()
    await expect(storeCard(page, CHAIN)).toHaveCount(0)

    // The empty state offers a way out: a larger distance, or stopping.
    await results(page).getByRole('button', {name: 'Within 50 km'}).click()
    await expect(page.getByText('No stores within 25 km')).toHaveCount(0)
    await results(page).getByRole('button', {name: 'Stop'}).click()
    await expect(storeCard(page, WIGS)).toBeVisible()
  })

  test('a postcode that is not one, or that we do not know, is explained', async ({page}) => {
    await openStores(page)

    await nearPostcode(page, 'abc')
    await expect(facet(page).getByRole('alert')).toContainText('Use a Dutch postcode, like 1234 AB')
    await nearPostcode(page, '1000 AA')
    await expect(facet(page).getByRole('alert')).toContainText('We do not know that postcode.')

    await expect(chip(page)).toHaveCount(0)
    await expect(storeCard(page, WIGS)).toBeVisible()
  })

  test('near me follows you to a store page: its shops show the distance, nearest first', async ({page}) => {
    await openStores(page)
    await nearPostcode(page, '3511 AB')
    await expect(chip(page)).toBeVisible()

    await storeCard(page, CHAIN).click()

    await expect(page.getByRole('heading', {level: 1, name: CHAIN})).toBeVisible()
    await expect(page.getByText('Nearest first', {exact: true})).toBeVisible()
    const rows = page.getByRole('list', {name: 'Shops'}).getByRole('listitem')
    await expect(rows).toHaveCount(2)
    await expect(rows.first()).toContainText('Utrecht')
    await expect(rows.first()).toContainText('under 1 km')
    await expect(rows.last()).toContainText('Groningen')
    await expect(shopRow(page, 'Groningen')).toContainText('160 km')
  })

  for (const persona of ['guest', 'user'] as const) {
    test(`${persona} can use it: it is open to everybody`, async ({page}) => {
      await openStores(page, persona)

      await nearPostcode(page, '3511 AB')

      await expect(chip(page)).toBeVisible()
      expect(await shownStores(page)).toEqual([CHAIN, ATELIER])
    })
  }
})

test.describe('near me with the browser location', () => {
  test.beforeEach(async ({page}) => {
    await seedNearMe(page)
  })

  test('a blocked location is explained and the postcode field still works', async ({page, context}) => {
    // Nothing is granted: the browser refuses.
    await context.clearPermissions()
    await openStores(page)
    await tickShops(page)

    await facet(page).getByRole('button', {name: 'Use my location'}).click()

    await expect(facet(page).getByRole('alert')).toContainText('Type your postcode instead.')
    await expect(chip(page)).toHaveCount(0)
    await expect(storeCard(page, WIGS)).toBeVisible()

    await nearPostcode(page, '3511 AB')
    await expect(chip(page)).toBeVisible()
    await expect(facet(page).getByText('Using your postcode area')).toBeVisible()
  })

  test('an allowed location filters the same way and says it uses your location', async ({page, context}) => {
    await context.grantPermissions(['geolocation'])
    await context.setGeolocation({latitude: 52.0882, longitude: 5.116})
    await openStores(page)
    await tickShops(page)

    await facet(page).getByRole('button', {name: 'Use my location'}).click()

    await expect(chip(page)).toBeVisible()
    await expect(facet(page).getByText('Using your location')).toBeVisible()
    expect(await shownStores(page)).toEqual([CHAIN, ATELIER])
    await expect(storeCard(page, CHAIN)).toContainText('Utrecht · under 1 km')
  })
})

test.describe('near me leaves no trace of where you are', () => {
  test.beforeEach(async ({page}) => {
    await seedNearMe(page)
  })

  const traces = (page: Page) => page.evaluate(() => ({
    local: {...localStorage},
    session: {...sessionStorage},
    cookies: document.cookie,
    url: location.href,
  }))

  test('not in storage, cookies, the address bar or any request; a reload forgets it', async ({page, context}) => {
    await openStores(page)
    const before = await traces(page)
    const requests: string[] = []
    page.on('request', request => requests.push(`${request.url()} ${request.postData() ?? ''}`))

    await nearPostcode(page, '3511 AB')
    await expect(chip(page)).toBeVisible()
    await facet(page).getByText('50 km', {exact: true}).click()
    await expect(page.getByText('Showing 3 stores')).toBeVisible()

    const after = await traces(page)
    expect(after.local).toEqual(before.local)
    expect(after.session).toEqual(before.session)
    expect(after.cookies).toBe(before.cookies)
    expect(await context.cookies()).toEqual([])
    expect(after.url).not.toMatch(/3511|52\.0|5\.11|lat|lng/i)
    expect(requests.filter(request => /3511|52\.08|5\.116|pdok|google/i.test(request))).toEqual([])
    // The mock backend saw nothing of it either: no row was written anywhere near this.
    expect(JSON.stringify(await mockRows(page, 'ModuleSettings'))).not.toMatch(/3511|52\.08/)

    // "Physical store" is in the address (it says nothing about where you are); the distance is not.
    await page.reload()
    await expect(storeCard(page, CHAIN)).toBeVisible()
    await expect(chip(page)).toHaveCount(0)
    await expect(where(page).getByLabel('Physical store')).toBeChecked()
    await expect(postcodeField(page)).toBeVisible()
    await expect(storeCard(page, WIGS)).toBeVisible()
  })

  test('the facet promises it in words', async ({page}) => {
    await openStores(page)
    await tickShops(page)

    await expect(facet(page).getByText('Your location stays in this browser.')).toBeVisible()
  })
})

test.describe('where to buy', () => {
  test.beforeEach(async ({page}) => {
    await seedNearMe(page)
  })

  test('near me only shows once "Physical store" is ticked, below the materials', async ({page}) => {
    await openStores(page, 'user')
    await expect(facet(page)).toHaveCount(0)
    const sections = await page.getByRole('complementary', {name: 'Filter stores'}).getByRole('heading', {level: 3}).allTextContents()
    const whereAt = sections.findIndex(name => /where to buy/i.test(name))
    expect(whereAt).toBeGreaterThan(sections.findIndex(name => /materials/i.test(name)))
    expect(whereAt).toBeLessThan(sections.findIndex(name => /price/i.test(name)))

    await tickShops(page)
    await expect(facet(page)).toBeVisible()
    await where(page).getByLabel('Physical store').uncheck()
    await expect(facet(page)).toHaveCount(0)
  })

  test('"Physical store" keeps stores with a shop; "Web store" the one without', async ({page}) => {
    await openStores(page)

    await where(page).getByLabel('Physical store').check()
    await expect(storeCard(page, WEBSHOP)).toHaveCount(0)
    expect((await shownStores(page)).sort()).toEqual([ATELIER, CHAIN, NAAIHOEK, WIGS].sort())

    await where(page).getByLabel('Physical store').uncheck()
    await where(page).getByLabel('Web store').check()
    expect(await shownStores(page)).toEqual([WEBSHOP])
    await expect(page).toHaveURL(/where=web/)
  })

  test('near me locks "Physical store" on and switches "Web store" off', async ({page}) => {
    await openStores(page)
    await nearPostcode(page, '3511 AB')

    await expect(where(page).getByLabel('Physical store')).toBeChecked()
    await expect(where(page).getByLabel('Physical store')).toBeDisabled()
    await expect(where(page).getByLabel('Web store')).toBeDisabled()
    await expect(page.getByText('Showing 2 stores')).toBeVisible()
  })

  test('while near me is on, "Newest" stays a sort choice', async ({page}) => {
    await openStores(page)
    await nearPostcode(page, '3511 AB')

    await page.getByRole('combobox', {name: 'Sort by'}).press('ArrowDown')
    await page.getByRole('option', {name: 'Newest'}).click()

    await expect(page.getByRole('combobox', {name: 'Sort by'})).toHaveValue('Newest')
    await expect(page.getByText('Showing 2 stores')).toBeVisible()
  })
})
