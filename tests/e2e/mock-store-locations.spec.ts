import {expect, test} from './fixtures/mock-mode'
import type {Page} from '@playwright/test'
import {OWNER, goToStoresList, mockStoreNames, nameField, passportCard, saveButton, storeCard, urlField} from './helpers/contributeStores'
import {gotoInApp, switchPersonaInApp} from './helpers/contributeTips'
import {signInAsPersona, type Persona} from './helpers/personas'
import {
  CHAIN,
  LOCAL,
  MINE,
  expectShopsLoaded,
  fillAddress,
  flag,
  mockRows,
  seedShops,
  shop,
  shopRow,
  shopsList,
  suggestion,
} from './helpers/storeLocations'

/**
 * Shops (branches) of a store, end to end: the editor section, the Shops card on the store page, suggesting and
 * reporting a shop, and the moderators' page. Who may do what (the spec's section 4 and
 * `tests/unit/ability.test.ts`): everybody reads; any signed-in member reports and suggests; the store's owner, a
 * moderator and an admin add a shop that is live at once and take one off.
 *
 * A full page load wipes the in-memory mock, so every flow stays inside one page session after its first sign-in
 * (`gotoInApp` / `switchPersonaInApp`) and starts from `seedShops`.
 */

const ADMIN_PAGE = '/admin/feedback'
/** Who reviews shop suggestions and reports: moderators and admins (CASL subject `Location`). */
const REVIEWERS = ['admin', 'moderator'] as const
/** The rows of the review queue (one list item each), narrowed to one kind by the label on the row. */
const queueRows = (page: Page, kind: 'Suggested shop' | 'Shop report') => page.locator('main').getByRole('listitem').filter({hasText: kind})
const suggestButton = (page: Page) => page.getByRole('button', {name: 'Suggest a shop'})
const addButton = (page: Page) => page.getByRole('button', {name: 'Add a shop'})
const reportButtons = (page: Page) => page.getByRole('button', {name: /^Report (?!this store)/})
const removeButtons = (page: Page) => page.getByRole('button', {name: /^Remove /})

/** Signs in without a reload and opens a store page. */
async function openStoreAs(page: Page, persona: Persona, store: {id: string; name: string}) {
  if (persona === 'guest') {
    await page.goto(`/stores/${store.id}`)
  } else {
    await signInAsPersona(page, persona)
    await gotoInApp(page, `/stores/${store.id}`)
  }
  await expectShopsLoaded(page, store.name)
}

/** Opens the suggest/add dialog, enters an address and sends it. Returns the dialog. */
async function sendAddress(page: Page, button: 'Suggest a shop' | 'Add a shop', address: {postcode: string; number: string; addition?: string}, submit: string) {
  await page.getByRole('button', {name: button}).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('textbox', {name: 'Postcode'})).toBeVisible()
  await fillAddress(dialog, address)
  await dialog.getByRole('button', {name: submit}).click()
  return dialog
}

test.describe('the Shops card on a store page', () => {
  test.beforeEach(async ({page}) => {
    await seedShops(page)
  })

  test('shows the nearest three by city, then every shop on "Show all"', async ({page}) => {
    await openStoreAs(page, 'guest', CHAIN)

    await expect(page.getByText('6 shops', {exact: true})).toBeVisible()
    await expect(shopsList(page).getByRole('listitem')).toHaveCount(3)
    await expect(shopRow(page, 'Amsterdam Centrum')).toBeVisible()
    await expect(shopRow(page, 'Den Haag')).toBeVisible()
    await expect(shopRow(page, 'Eindhoven')).toContainText('Stratumseind 3-2')
    await expect(shopRow(page, 'Utrecht Oudegracht')).toHaveCount(0)

    await page.getByRole('button', {name: 'Show all 6 shops'}).click()
    await expect(shopsList(page).getByRole('listitem')).toHaveCount(6)
    await expect(shopRow(page, 'Utrecht Oudegracht')).toContainText('Oudegracht 12')
    await expect(shopRow(page, 'Utrecht Oudegracht')).toContainText('3511 AB Utrecht')

    await page.getByRole('button', {name: 'Show fewer'}).click()
    await expect(shopsList(page).getByRole('listitem')).toHaveCount(3)
  })

  test('every shop links to its address on Google Maps, in a new tab', async ({page}) => {
    await openStoreAs(page, 'guest', CHAIN)

    const link = shopRow(page, 'Amsterdam Centrum').getByRole('link', {name: 'Open in Google Maps'})
    await expect(link).toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=Nieuwmarkt%2040%2C%201011%20PA%20Amsterdam')
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link).toHaveAttribute('rel', /noopener/)
  })

  test('a store without a website is found by its shop and has no website link', async ({page}) => {
    await openStoreAs(page, 'guest', LOCAL)

    await expect(shopRow(page, 'Maastricht')).toContainText('Maastrichter Smedenstraat 9')
    await expect(page.getByText('1 shop', {exact: true})).toBeVisible()
    await expect(page.getByRole('link', {name: /^Visit /})).toHaveCount(0)
  })

  test('a store with no shops says so', async ({page}) => {
    await openStoreAs(page, 'guest', MINE)

    await expect(page.getByText('No shops listed yet.')).toBeVisible()
    await expect(shopsList(page)).toHaveCount(0)
  })

  test('a guest can look but not report, suggest or add @smoke', async ({page}) => {
    await openStoreAs(page, 'guest', CHAIN)

    await expect(shopRow(page, 'Amsterdam Centrum')).toBeVisible()
    await expect(reportButtons(page)).toHaveCount(0)
    await expect(removeButtons(page)).toHaveCount(0)
    await expect(suggestButton(page)).toHaveCount(0)
    await expect(addButton(page)).toHaveCount(0)
  })

  // Who gets which control on which store. `mine` is owned by the member `cosplayer` (persona `user`); `chain` by admin.
  const CONTROLS: {persona: Persona; store: typeof CHAIN | typeof MINE; action: 'Suggest a shop' | 'Add a shop'; canRemove: boolean; why: string}[] = [
    {persona: 'user', store: CHAIN, action: 'Suggest a shop', canRemove: false, why: 'a member on a store that is not theirs only suggests'},
    {persona: 'user2', store: CHAIN, action: 'Suggest a shop', canRemove: false, why: 'another member only suggests'},
    {persona: 'user2', store: MINE, action: 'Suggest a shop', canRemove: false, why: 'someone else on the owner\'s store only suggests'},
    {persona: 'user', store: MINE, action: 'Add a shop', canRemove: true, why: 'the owner adds and removes shops'},
    {persona: 'moderator', store: CHAIN, action: 'Add a shop', canRemove: true, why: 'a moderator manages any store'},
    {persona: 'admin', store: CHAIN, action: 'Add a shop', canRemove: true, why: 'an admin manages any store'},
  ]
  for (const {persona, store, action, canRemove, why} of CONTROLS) {
    test(`${persona} on ${store.id}: "${action}", ${canRemove ? 'can' : 'cannot'} remove (${why})`, async ({page}) => {
      await seedShops(page, {Location: [shop('loc-mine', MINE.id, 'utrecht', 1), shop('loc-chain', CHAIN.id, 'amsterdam', 40)]})
      await openStoreAs(page, persona, store)
      await expect(shopsList(page).getByRole('listitem')).toHaveCount(1)

      await expect(page.getByRole('button', {name: action})).toBeVisible()
      await expect(page.getByRole('button', {name: action === 'Add a shop' ? 'Suggest a shop' : 'Add a shop'})).toHaveCount(0)
      await expect(reportButtons(page)).toHaveCount(1)
      await expect(removeButtons(page)).toHaveCount(canRemove ? 1 : 0)
    })
  }
})

test.describe('suggesting a shop', () => {
  test.beforeEach(async ({page}) => {
    await seedShops(page)
  })

  test('a suggestion waits for a moderator and is not public', async ({page}) => {
    await openStoreAs(page, 'user2', CHAIN)

    await sendAddress(page, 'Suggest a shop', {postcode: '4811 dd', number: '31'}, 'Send suggestion')

    await expect(page.getByText('Thanks! A moderator will check this shop.')).toBeVisible()
    await expect(page.getByText('Waiting for a moderator.')).toBeVisible()
    await expect(page.getByText('Ginnekenstraat 31')).toBeVisible()
    // Nothing went live: the public list keeps its six shops.
    await expect(page.getByText('6 shops', {exact: true})).toBeVisible()
    await expect(shopRow(page, 'Breda')).toHaveCount(0)
    expect(await mockRows(page, 'Location')).toHaveLength(7)
    expect(await mockRows(page, 'LocationSuggestion')).toHaveLength(1)
  })

  test('the person can take back their own suggestion', async ({page}) => {
    await openStoreAs(page, 'user2', CHAIN)
    await sendAddress(page, 'Suggest a shop', {postcode: '4811 DD', number: '31'}, 'Send suggestion')
    await expect(page.getByText('Waiting for a moderator.')).toBeVisible()

    await page.getByRole('button', {name: 'Dismiss this suggestion'}).click()

    await expect(page.getByText('Waiting for a moderator.')).toHaveCount(0)
    expect(await mockRows(page, 'LocationSuggestion')).toHaveLength(0)
  })

  for (const reviewer of REVIEWERS) {
  test(`${reviewer} approves it: the shop goes live and the suggester no longer waits`, async ({page}) => {
    await openStoreAs(page, 'user2', CHAIN)
    await sendAddress(page, 'Suggest a shop', {postcode: '4811 DD', number: '31', addition: 'a'}, 'Send suggestion')
    await expect(page.getByText('Waiting for a moderator.')).toBeVisible()

    await switchPersonaInApp(page, reviewer, ADMIN_PAGE)
    const suggestions = queueRows(page, 'Suggested shop')
    await expect(suggestions).toContainText('Stoffenparadijs')
    await expect(suggestions).toContainText('Ginnekenstraat 31A, 4811 DD Breda')
    await suggestions.getByRole('button', {name: 'Approve'}).click()
    await expect(page.getByText('Shop approved')).toBeVisible()
    await expect(suggestions).toHaveCount(0)

    await switchPersonaInApp(page, 'user2', `/stores/${CHAIN.id}`)
    await expectShopsLoaded(page, CHAIN.name)
    await expect(page.getByText('7 shops', {exact: true})).toBeVisible()
    await expect(shopRow(page, 'Breda')).toContainText('Ginnekenstraat 31A')
    await expect(page.getByText('Waiting for a moderator.')).toHaveCount(0)
  })
  }

  for (const reviewer of REVIEWERS) {
  test(`${reviewer} rejects it with a reason: the shop stays off and the suggester reads why`, async ({page}) => {
    await openStoreAs(page, 'user2', CHAIN)
    await sendAddress(page, 'Suggest a shop', {postcode: '4811 DD', number: '31'}, 'Send suggestion')
    await expect(page.getByText('Waiting for a moderator.')).toBeVisible()

    await switchPersonaInApp(page, reviewer, ADMIN_PAGE)
    const suggestions = queueRows(page, 'Suggested shop')
    await suggestions.getByRole('button', {name: 'Reject'}).click()
    await suggestions.getByText('wrong address', {exact: true}).click()
    await expect(suggestions.getByRole('radio', {name: 'wrong address'})).toBeChecked()
    await suggestions.getByRole('textbox', {name: 'Note for the person (optional)'}).fill('Check the house number')
    await suggestions.getByRole('button', {name: 'Reject', exact: true}).click()
    await expect(page.getByText('Suggestion rejected')).toBeVisible()
    await expect(suggestions).toHaveCount(0)

    await switchPersonaInApp(page, 'user2', `/stores/${CHAIN.id}`)
    await expectShopsLoaded(page, CHAIN.name)
    await expect(page.getByText(/Not added: wrong address\./)).toBeVisible()
    await expect(page.getByText('Check the house number')).toBeVisible()
    await expect(page.getByText('6 shops', {exact: true})).toBeVisible()
    await expect(shopRow(page, 'Breda')).toHaveCount(0)
  })
  }

  test('a rejected address can be suggested again and is then waiting again', async ({page}) => {
    await seedShops(page, {
      LocationSuggestion: [suggestion('sug-rejected', CHAIN.id, OWNER.user2, 'amersfoort', 5, {status: 'rejected', rejectReason: 'duplicate'})],
    })
    await openStoreAs(page, 'user2', CHAIN)
    await expect(page.getByText(/Not added: already listed\./)).toBeVisible()

    await sendAddress(page, 'Suggest a shop', {postcode: '3811 AB', number: '5'}, 'Send suggestion')

    await expect(page.getByText('Waiting for a moderator.')).toBeVisible()
    await expect(page.getByText(/Not added: already listed\./)).toHaveCount(0)
  })

  // Another person's suggestions are none of your business: only the suggester sees the answer on the store page.
  const SEES_ANSWER: {persona: Persona; sees: boolean}[] = [
    {persona: 'user2', sees: true},
    {persona: 'user', sees: false},
    {persona: 'admin', sees: false},
    {persona: 'guest', sees: false},
  ]
  for (const {persona, sees} of SEES_ANSWER) {
    test(`${persona} ${sees ? 'sees' : 'does not see'} the suggestion of maker2 on the store page`, async ({page}) => {
      await seedShops(page, {
        LocationSuggestion: [
          suggestion('sug-wait', CHAIN.id, OWNER.user2, 'amersfoort', 5),
          suggestion('sug-no', CHAIN.id, OWNER.user2, 'zwolle', 7, {status: 'rejected', rejectReason: 'not_a_shop', rejectNote: 'That is an office'}),
        ],
      })
      await openStoreAs(page, persona, CHAIN)

      const waiting = page.getByText('Waiting for a moderator.')
      const rejected = page.getByText('That is an office')
      if (sees) {
        await expect(waiting).toBeVisible()
        await expect(rejected).toBeVisible()
      } else {
        await expect(page.getByText('6 shops', {exact: true})).toBeVisible()
        await expect(waiting).toHaveCount(0)
        await expect(rejected).toHaveCount(0)
      }
    })
  }

  test('the address form says what is wrong with an address and saves nothing', async ({page}) => {
    await openStoreAs(page, 'user', MINE)
    const dialog = await sendAddress(page, 'Add a shop', {postcode: '9999 ZZ', number: '1'}, 'Add shop')

    // Unknown address: a plain message, nothing is saved, the dialog stays.
    await expect(dialog.getByRole('alert')).toContainText('We could not find this address. Check the postcode and house number.')
    expect(await mockRows(page, 'Location')).toHaveLength(7)

    await dialog.getByRole('textbox', {name: 'Postcode'}).fill('abc')
    await dialog.getByRole('button', {name: 'Add shop'}).click()
    await expect(dialog.getByText('Use a Dutch postcode, like 1234 AB')).toBeVisible()
    expect(await mockRows(page, 'Location')).toHaveLength(7)
  })
})

test.describe('adding a shop as owner, moderator or admin', () => {
  const MANAGERS: {persona: Persona; store: typeof CHAIN | typeof MINE; shops: number}[] = [
    {persona: 'user', store: MINE, shops: 1},
    {persona: 'moderator', store: CHAIN, shops: 7},
    {persona: 'admin', store: CHAIN, shops: 7},
  ]
  for (const {persona, store, shops} of MANAGERS) {
    test(`${persona} adds a shop to ${store.id}: it is live at once`, async ({page}) => {
      await seedShops(page)
      await openStoreAs(page, persona, store)

      await sendAddress(page, 'Add a shop', {postcode: '1011 AB', number: '5'}, 'Add shop')

      await expect(page.getByText('Shop added')).toBeVisible()
      await expect(shopRow(page, 'Amsterdam')).toContainText('Nieuwmarkt 5')
      await expect(page.getByText(shops === 1 ? '1 shop' : `${shops} shops`, {exact: true})).toBeVisible()
      await expect(page.getByText('Waiting for a moderator.')).toHaveCount(0)
      expect(await mockRows(page, 'LocationSuggestion')).toHaveLength(0)
    })
  }

  test('the same address twice is refused', async ({page}) => {
    await seedShops(page)
    await openStoreAs(page, 'admin', CHAIN)

    const dialog = await sendAddress(page, 'Add a shop', {postcode: '3511 AB', number: '12'}, 'Add shop')

    await expect(dialog.getByRole('alert')).toContainText('This shop is already listed.')
    expect(await mockRows(page, 'Location')).toHaveLength(7)
  })

  test('a failing address lookup asks to try again later and saves nothing', async ({page}) => {
    await seedShops(page)
    await openStoreAs(page, 'user', MINE)
    await page.evaluate(() => window.__E2E_MOCK__?.setFlags({forceAddressLookupFailure: true}))

    const dialog = await sendAddress(page, 'Add a shop', {postcode: '3511 AB', number: '14'}, 'Add shop')

    await expect(dialog.getByRole('alert')).toContainText('The address lookup is not available right now. Try again in a moment.')
    expect(await mockRows(page, 'Location')).toHaveLength(7)
  })

  for (const persona of ['user', 'moderator', 'admin'] as const) {
    test(`${persona} can take a shop off`, async ({page}) => {
      await seedShops(page, {Location: [shop('loc-x', persona === 'user' ? MINE.id : CHAIN.id, 'utrecht', 12, {label: 'Utrecht Oudegracht'})]})
      await openStoreAs(page, persona, persona === 'user' ? MINE : CHAIN)
      await expect(shopRow(page, 'Utrecht Oudegracht')).toBeVisible()

      await page.getByRole('button', {name: 'Remove Utrecht Oudegracht'}).click()

      await expect(page.getByText('No shops listed yet.')).toBeVisible()
      await expect(shopRow(page, 'Utrecht Oudegracht')).toHaveCount(0)
    })
  }
})

test.describe('reporting a shop', () => {
  for (const reviewer of REVIEWERS) {
  test(`a member reports a shop and ${reviewer} removes it`, async ({page}) => {
    await seedShops(page)
    await openStoreAs(page, 'user', CHAIN)

    await page.getByRole('button', {name: 'Report Amsterdam Centrum'}).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByText('The address is wrong', {exact: true}).click()
    await expect(dialog.getByRole('radio', {name: 'The address is wrong'})).toBeChecked()
    await dialog.getByRole('textbox', {name: 'Anything we should know? (optional)'}).fill('It is on the other side of the square')
    await dialog.getByRole('button', {name: 'Send report'}).click()
    await expect(page.getByText('Thanks, a moderator will have a look.')).toBeVisible()
    // Reporting does not take the shop off by itself.
    await expect(shopRow(page, 'Amsterdam Centrum')).toBeVisible()

    await switchPersonaInApp(page, reviewer, ADMIN_PAGE)
    const reports = queueRows(page, 'Shop report')
    await expect(reports).toContainText('Stoffenparadijs')
    await expect(reports).toContainText('Nieuwmarkt 40, 1011 PA Amsterdam')
    await expect(reports).toContainText('The address is wrong')
    await expect(reports).toContainText('It is on the other side of the square')
    await reports.getByRole('button', {name: 'Remove shop'}).click()
    await expect(page.getByText('Shop removed')).toBeVisible()
    await expect(reports).toHaveCount(0)

    await switchPersonaInApp(page, 'user', `/stores/${CHAIN.id}`)
    await expectShopsLoaded(page, CHAIN.name)
    await expect(page.getByText('5 shops', {exact: true})).toBeVisible()
    await expect(shopRow(page, 'Amsterdam Centrum')).toHaveCount(0)
  })
  }

  for (const reviewer of REVIEWERS) {
  test(`${reviewer} dismisses a report: the shop stays`, async ({page}) => {
    await seedShops(page, {LocationFlag: [flag('flag-1', 'loc-amsterdam', CHAIN.id, OWNER.user2, 'closed', 'Shut since March')]})
    await openStoreAs(page, reviewer, CHAIN)
    await gotoInApp(page, ADMIN_PAGE)

    const reports = queueRows(page, 'Shop report')
    await expect(reports).toContainText('Shut since March')
    await reports.getByRole('button', {name: 'Dismiss'}).click()
    await expect(page.getByText('Report dismissed')).toBeVisible()
    await expect(reports).toHaveCount(0)

    await gotoInApp(page, `/stores/${CHAIN.id}`)
    await expectShopsLoaded(page, CHAIN.name)
    await expect(page.getByText('6 shops', {exact: true})).toBeVisible()
    await expect(shopRow(page, 'Amsterdam Centrum')).toBeVisible()
  })
  }

  test('the same person cannot report the same shop twice', async ({page}) => {
    await seedShops(page, {LocationFlag: [flag('flag-1', 'loc-amsterdam', CHAIN.id, OWNER.user, 'closed')]})
    await openStoreAs(page, 'user', CHAIN)

    await page.getByRole('button', {name: 'Report Amsterdam Centrum'}).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', {name: 'Send report'}).click()

    await expect(dialog.getByRole('alert')).toBeVisible()
    expect(await mockRows(page, 'LocationFlag')).toHaveLength(1)
  })

  test('the report dialog can be cancelled without sending anything', async ({page}) => {
    await seedShops(page)
    await openStoreAs(page, 'user2', CHAIN)

    await page.getByRole('button', {name: 'Report Amsterdam Centrum'}).click()
    await page.getByRole('dialog').getByRole('button', {name: 'Cancel'}).click()

    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(await mockRows(page, 'LocationFlag')).toHaveLength(0)
  })
})

test.describe('the store review page: shop addresses', () => {
  const queue = () => ({
    LocationSuggestion: [suggestion('sug-1', CHAIN.id, OWNER.user2, 'amersfoort', 5, {label: 'Amersfoort'})],
    LocationFlag: [flag('flag-1', 'loc-amsterdam', CHAIN.id, OWNER.user, 'not_a_shop')],
  })

  for (const reviewer of REVIEWERS) {
  test(`${reviewer} sees what is waiting and what is reported`, async ({page}) => {
    await seedShops(page, queue())
    await signInAsPersona(page, reviewer)
    await gotoInApp(page, ADMIN_PAGE)

    await expect(page.getByRole('heading', {level: 1, name: 'Feedback review'})).toBeVisible()
    await expect(page.getByText('2 waiting')).toBeVisible()
    const suggestions = queueRows(page, 'Suggested shop')
    await expect(suggestions).toContainText('Langestraat 5, 3811 AB Amersfoort')
    await expect(suggestions.getByRole('button', {name: 'Approve'})).toBeVisible()
    await expect(suggestions.getByRole('link', {name: 'Stoffenparadijs'})).toHaveAttribute('href', `/stores/${CHAIN.id}`)
    const reports = queueRows(page, 'Shop report')
    await expect(reports).toContainText('This is not a shop')
    await expect(reports.getByRole('button', {name: 'Dismiss'})).toBeVisible()
  })

  test(`the Admin hub has a Feedback review card for ${reviewer}, with the work waiting on it`, async ({page}) => {
    await seedShops(page, queue())
    await signInAsPersona(page, reviewer)
    await gotoInApp(page, '/admin')

    const card = page.getByRole('link', {name: /Feedback review/})
    await expect(card).toContainText('2 waiting')
    await card.click()

    await expect(page).toHaveURL(ADMIN_PAGE)
    await expect(page.getByRole('heading', {level: 1, name: 'Feedback review'})).toBeVisible()
  })
  }

  test('the Admin hub has no Feedback review card for a plain member', async ({page}) => {
    await seedShops(page, queue())
    await signInAsPersona(page, 'user')
    await gotoInApp(page, '/admin')

    await expect(page).toHaveURL('/403')
    await expect(page.getByRole('link', {name: /Feedback review/})).toHaveCount(0)
  })

  test('rejecting can be cancelled and then nothing changes', async ({page}) => {
    await seedShops(page, queue())
    await signInAsPersona(page, 'admin')
    await gotoInApp(page, ADMIN_PAGE)
    const suggestions = queueRows(page, 'Suggested shop')

    await suggestions.getByRole('button', {name: 'Reject'}).click()
    await suggestions.getByRole('button', {name: 'Cancel'}).click()

    await expect(suggestions.getByRole('button', {name: 'Approve'})).toBeVisible()
    expect((await mockRows(page, 'LocationSuggestion'))[0]).toMatchObject({status: 'pending'})
  })

  // Who may open the page: moderators and admins; guests sign in first, plain members get /403.
  test('a guest is sent to sign in', async ({page}) => {
    await seedShops(page)
    await page.goto(ADMIN_PAGE)

    await expect(page).toHaveURL(new RegExp(`/login\\?redirect=${ADMIN_PAGE.replace(/\//g, '\\/')}`))
    await expect(page.getByRole('button', {name: 'Continue with Google'})).toBeVisible()
  })

  for (const persona of ['user', 'user2'] as const) {
    test(`${persona} (a plain member) is turned away with 403`, async ({page}) => {
      await seedShops(page, queue())
      await signInAsPersona(page, persona)
      await page.goto(ADMIN_PAGE)

      await expect(page).toHaveURL('/403')
      await expect(page.getByRole('heading', {name: /You shall not pass!/i})).toBeVisible()
      await expect(page.getByRole('button', {name: 'Approve'})).toHaveCount(0)
    })
  }

  // Moderators hold no `admin` action on Store in this app (src/modules/stores/index.ts), so for now the page is
  // for admins only. Pending policy decision: if moderators should review shops, this test flips.

  test('a moderator still has no Stores admin area: /admin/stores stays closed while the store review page is open', async ({page}) => {
    await seedShops(page)
    await signInAsPersona(page, 'moderator')
    await page.goto('/admin/stores')

    await expect(page).toHaveURL('/403')
  })
})

test.describe('the editor: a store with a shop address and no website', () => {
  const sideDoor = (page: Page) => page.getByRole('button', {name: 'No website? Add a shop address instead'})
  const shopsSection = (page: Page) => page.getByRole('region', {name: 'Shops'})
  const paymentOption = (page: Page, name: string) => page.getByRole('listbox', {name: 'Payment methods *'}).getByRole('option', {name})

  test.beforeEach(async ({page}) => {
    await seedShops(page)
  })

  async function startWithoutWebsite(page: Page) {
    await signInAsPersona(page, 'user')
    await page.goto('/stores/add')
    await sideDoor(page).click()
    await expect(nameField(page)).toBeVisible()
  }

  test('the side door opens the editor with no website: no shipping questions, and a shop needs a name first', async ({page}) => {
    await startWithoutWebsite(page)

    await expect(page.getByText('No website. This store is found by its shop address.')).toBeVisible()
    await expect(page.getByRole('listbox', {name: 'Shipping Time'})).toHaveCount(0)
    await expect(page.getByRole('listbox', {name: 'Ships From'})).toHaveCount(0)
    await expect(shopsSection(page).getByText('Give the store a name first. A shop needs a store to belong to.')).toBeVisible()
    await expect(paymentOption(page, 'Card in the shop')).toHaveCount(0)
    await expect(paymentOption(page, 'iDEAL')).toBeVisible()
  })

  test('adding the first shop saves the store, lists the shop and offers paying in the shop', async ({page}) => {
    await startWithoutWebsite(page)
    await nameField(page).fill('Knutselhoek Utrecht')

    await fillAddress(shopsSection(page), {postcode: '3511 ab', number: '14'})
    await shopsSection(page).getByRole('button', {name: 'Add shop'}).click()

    const row = shopsSection(page).getByRole('listitem').filter({hasText: 'Oudegracht 14'})
    await expect(row).toContainText('3511 AB Utrecht')
    await expect(paymentOption(page, 'Card in the shop')).toBeVisible()
    await expect(paymentOption(page, 'Cash in the shop')).toBeVisible()
    // The form is ready for the next shop.
    await expect(shopsSection(page).getByRole('textbox', {name: 'Postcode'})).toHaveValue('')
  })

  test('publishing needs a website or a shop; with a shop it goes through and the store is found by it', async ({page}) => {
    await startWithoutWebsite(page)
    await nameField(page).fill('Knutselhoek Utrecht')
    await page.getByRole('option', {name: 'Fabric', exact: true}).click()
    await paymentOption(page, 'iDEAL').click()

    await saveButton(page).click()
    await expect(page.getByText('Add a website or at least one shop address')).toBeVisible()
    expect(await mockStoreNames(page)).not.toContain('Knutselhoek Utrecht')

    await fillAddress(shopsSection(page), {postcode: '3511 AB', number: '14'})
    await shopsSection(page).getByRole('button', {name: 'Add shop'}).click()
    await expect(shopsSection(page).getByRole('listitem')).toHaveCount(1)
    await paymentOption(page, 'Card in the shop').click()
    await saveButton(page).click()

    await expect(page).toHaveURL(/\/stores\/[\w-]+$/)
    await expect(page.getByRole('heading', {level: 1, name: 'Knutselhoek Utrecht'})).toBeVisible()
    await expect(shopRow(page, 'Utrecht')).toContainText('Oudegracht 14')
    await expect(passportCard(page).first()).toContainText('Card in the shop')
    await expect(page.getByRole('link', {name: /^Visit /})).toHaveCount(0)
    expect(await mockStoreNames(page)).toContain('Knutselhoek Utrecht')
  })

  test('taking the only shop off puts the publish block back', async ({page}) => {
    await startWithoutWebsite(page)
    await nameField(page).fill('Knutselhoek Utrecht')
    await page.getByRole('option', {name: 'Fabric', exact: true}).click()
    await paymentOption(page, 'iDEAL').click()
    await fillAddress(shopsSection(page), {postcode: '3511 AB', number: '14'})
    await shopsSection(page).getByRole('button', {name: 'Add shop'}).click()
    await expect(shopsSection(page).getByRole('listitem')).toHaveCount(1)

    await shopsSection(page).getByRole('button', {name: 'Remove Utrecht'}).click()
    await page.getByRole('dialog').getByRole('button', {name: 'Delete'}).click()
    await expect(shopsSection(page).getByRole('listitem')).toHaveCount(0)
    await saveButton(page).click()

    await expect(page.getByText('Add a website or at least one shop address')).toBeVisible()
    expect(await mockStoreNames(page)).not.toContain('Knutselhoek Utrecht')
  })

  test('an address that does not exist is explained inline and no shop is added', async ({page}) => {
    await startWithoutWebsite(page)
    await nameField(page).fill('Knutselhoek Utrecht')

    await fillAddress(shopsSection(page), {postcode: '9999 ZZ', number: '1'})
    await shopsSection(page).getByRole('button', {name: 'Add shop'}).click()

    await expect(shopsSection(page).getByRole('alert')).toContainText('We could not find this address. Check the postcode and house number.')
    await expect(shopsSection(page).getByRole('listitem')).toHaveCount(0)
    await expect(paymentOption(page, 'Card in the shop')).toHaveCount(0)
  })

  test('typing a postcode and house number shows the address before anything is added', async ({page}) => {
    await startWithoutWebsite(page)
    await nameField(page).fill('Knutselhoek Utrecht')

    await fillAddress(shopsSection(page), {postcode: '3511 ab', number: '14'})

    await expect(shopsSection(page).getByText('Oudegracht 14, 3511 AB Utrecht')).toBeVisible()
    // Nothing is listed yet: it is only a preview.
    await expect(shopsSection(page).getByRole('listitem')).toHaveCount(0)
    // Changing a digit takes the old address away, and an unknown postcode says so without pressing Add.
    await shopsSection(page).getByRole('textbox', {name: 'Postcode'}).fill('9999 ZZ')
    await expect(shopsSection(page).getByText('Oudegracht 14, 3511 AB Utrecht')).toHaveCount(0)
    await expect(shopsSection(page).getByRole('alert')).toContainText('We could not find this address. Check the postcode and house number.')
  })

  test('with a website the shipping questions are back, and paying in a shop is offered only once there is a shop', async ({page}) => {
    await signInAsPersona(page, 'user')
    await page.goto('/stores/add')
    await urlField(page).fill('https://example.org')
    await page.getByRole('button', {name: 'Look Up'}).click()
    await expect(nameField(page)).toBeVisible()

    await expect(page.getByRole('listbox', {name: 'Shipping Time'})).toBeVisible()
    await expect(page.getByRole('listbox', {name: 'Ships From'})).toBeVisible()
    await expect(paymentOption(page, 'Card in the shop')).toHaveCount(0)

    await fillAddress(shopsSection(page), {postcode: '3511 AB', number: '14'})
    await shopsSection(page).getByRole('button', {name: 'Add shop'}).click()
    await expect(paymentOption(page, 'Card in the shop')).toBeVisible()
    await expect(page.getByRole('listbox', {name: 'Shipping Time'})).toBeVisible()
  })

  test('a guest cannot reach the add form, so not the side door either', async ({page}) => {
    await page.goto('/stores/add')

    await expect(page).toHaveURL(/\/login\?redirect=\/stores\/add/)
    await expect(sideDoor(page)).toHaveCount(0)
  })
})

test.describe('shops on the stores list', () => {
  test('a card shows how many shops the store has, or the city of its only shop', async ({page}) => {
    await seedShops(page)
    await page.goto('/stores')

    await expect(storeCard(page, /Stoffenparadijs/)).toContainText('6 shops')
    await expect(storeCard(page, /Knutselhoek Maastricht/)).toContainText('Maastricht')
    await expect(storeCard(page, /Cosplayer Fabrics/)).toBeVisible()
    await expect(storeCard(page, /Cosplayer Fabrics/)).not.toContainText('shop')
  })

  test('the list is reachable from the app menu and still shows the pill', async ({page}) => {
    await seedShops(page)
    await page.goto('/')
    await goToStoresList(page)

    await expect(storeCard(page, /Stoffenparadijs/)).toContainText('6 shops')
  })
})
