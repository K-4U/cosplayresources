import {expect, test} from './fixtures/mock-mode'
import type {Page} from '@playwright/test'
import type {Persona} from './helpers/personas'
import {
  OTHER_STORE,
  OWN_STORE,
  addStoreViaUi,
  descriptionField,
  expectOnDetail,
  fillEditor,
  goToStoresList,
  lookUpUrl,
  mainArea,
  menuDelete,
  menuEdit,
  menuRetakeScreenshot,
  mockStoreNames,
  nameField,
  openStoreDetail,
  openStoreMenu,
  passportCard,
  saveButton,
  seedStores,
  signInAs,
  storeCard,
  storeMenuButton,
  toggleFilter,
  urlField,
  type StoreInput,
} from './helpers/contributeStores'

/**
 * Contribute: stores. Adding and editing a store end to end, and who may and may not do it.
 * Intended policy (tests/unit/ability.test.ts): guests read only; members add stores and edit / delete their OWN;
 * moderators and admins edit / delete any store.
 *
 * Mock state is wiped by every full page load, so each test stays inside one page session after its first goto
 * (in-app navigation only) or seeds the stores it needs (`seedStores`).
 */

const FULL_STORE: StoreInput & {name: string; description: string} = {
  url: 'satin-silk-atelier.example.org',
  name: 'Satin & Silk Atelier',
  description: 'Hand dyed satin and silk, shipped fast',
  tags: ['Fabric'],
  newTags: ['Cosplay Armor'],
  priceRange: 'Premium',
  shippingTime: 'Next day',
  shipFrom: ['EU', 'China'],
  payments: ['iDEAL', 'PayPal'],
  languages: ['English', 'Dutch'],
}
const NOT_FOUND_TITLE = 'Page not found'
const FULL_STORE_URL = 'https://satin-silk-atelier.example.org'
const FULL_STORE_DOMAIN = 'satin-silk-atelier.example.org'

/** The facts of a store as the passport card on its detail page lists them. */
async function expectFacts(page: Page, facts: Record<string, string>) {
  for (const [label, value] of Object.entries(facts)) {
    await expect(passportCard(page)).toMatchAriaSnapshot(`
      - term: ${label}
      - definition: ${value}
    `)
  }
}

async function expectNoFact(page: Page, label: string) {
  await expect(passportCard(page).getByRole('term', {name: label, exact: true})).toHaveCount(0)
}

/** Everybody gets the "..." menu (Report, Suggest a change); only the owner and staff find Edit and Delete in it. */
async function expectMenuWithoutEditOrDelete(page: Page) {
  await storeMenuButton(page).click()
  await expect(page.getByRole('listitem').filter({hasText: /^Suggest a change$/})).toBeVisible()
  await expect(menuEdit(page)).toHaveCount(0)
  await expect(menuDelete(page)).toHaveCount(0)
}

test.describe('add a store: the URL step', () => {
  test('looking up a URL prefills name, description and favicon, and all of them can be changed', async ({page}) => {
    await signInAs(page, 'user')
    await lookUpUrl(page, 'cosplay-fabrics.example.org')

    // Prefilled from the mock's metadata lookup.
    await expect(nameField(page)).toHaveValue('Mock title')
    await expect(descriptionField(page)).toHaveText('Mock metadata description')
    // (The icon itself never loads in the test browser, so it is hidden; its address is what the lookup filled in.)
    await expect(page.getByAltText('Mock title')).toHaveAttribute('src', 'https://cosplay-fabrics.example.org/favicon.ico')
    // The protocol-less address was completed.
    await expect(page.getByText('https://cosplay-fabrics.example.org', {exact: true})).toBeVisible()

    await fillEditor(page, {name: 'Edited by hand', description: 'My own words about this shop'})
    await expect(nameField(page)).toHaveValue('Edited by hand')
    await expect(descriptionField(page)).toHaveText('My own words about this shop')
  })

  test('the values the user edited, not the looked-up ones, are what gets saved', async ({page}) => {
    await signInAs(page, 'user')
    await lookUpUrl(page, 'cosplay-fabrics.example.org')
    await fillEditor(page, {name: 'Edited by hand', description: 'My own words about this shop', tags: ['Fabric'], payments: ['iDEAL']})
    await saveButton(page).click()
    await page.getByRole('dialog', {name: /Publish/}).getByRole('button', {name: /^Publish/}).click()

    await expectOnDetail(page, 'Edited by hand', /\/stores\/[\w-]+$/)
    await expect(mainArea(page).getByText('My own words about this shop')).toBeVisible()
    await expect(page.getByText('Mock title')).toHaveCount(0)
    await expect(page.getByText('Mock metadata description')).toHaveCount(0)
  })

  const invalidUrls = [
    {typed: '', message: 'Please enter a URL.'},
    {typed: '   ', message: 'Please enter a URL.'},
    {typed: 'https://', message: 'Please enter a valid URL (e.g. https://example.com).'},
    {typed: 'not a url', message: 'Please enter a valid domain (e.g. example.com).'},
    {typed: 'localhost', message: 'Please enter a valid domain (e.g. example.com).'},
    {typed: 'shop.c', message: 'Please enter a valid domain (e.g. example.com).'},
  ]
  for (const {typed, message} of invalidUrls) {
    test(`the URL "${typed}" is refused with a message and creates nothing`, async ({page}) => {
      await signInAs(page, 'user')
      await page.goto('/stores/add')
      await urlField(page).fill(typed)
      await page.getByRole('button', {name: 'Look Up'}).click()

      await expect(page.getByText(message)).toBeVisible()
      await expect(nameField(page)).toHaveCount(0)
      expect(await mockStoreNames(page)).toEqual(['Foam Depot'])
    })
  }

  test('pressing Enter in the URL field looks the address up', async ({page}) => {
    await signInAs(page, 'user')
    await page.goto('/stores/add')
    await urlField(page).fill('cosplay-fabrics.example.org')
    await urlField(page).press('Enter')

    await expect(nameField(page)).toHaveValue('Mock title')
  })

  test('"Change URL" goes back to the URL step and a new lookup replaces the address', async ({page}) => {
    await signInAs(page, 'user')
    await lookUpUrl(page, 'cosplay-fabrics.example.org')
    await page.getByRole('button', {name: 'Change URL'}).click()

    await expect(urlField(page)).toHaveValue('https://cosplay-fabrics.example.org')
    await urlField(page).fill('second-shop.example.org')
    await page.getByRole('button', {name: 'Look Up'}).click()
    await expect(page.getByText('https://second-shop.example.org', {exact: true})).toBeVisible()
  })

  test('Cancel on the URL step with an address typed asks first, then returns to the list without creating a store', async ({page}) => {
    await signInAs(page, 'user')
    await page.goto('/stores/add')
    await urlField(page).fill('cosplay-fabrics.example.org')
    await page.getByRole('link', {name: 'Cancel'}).click()

    // Nothing is saved on this step, so leaving loses the address: the dialog says so.
    const dialog = page.getByRole('dialog', {name: "You'll lose this address"})
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', {name: 'Leave without saving'}).click()

    await expect(page).toHaveURL('/stores')
    await expect(storeCard(page, 'Foam Depot')).toBeVisible()
    expect(await mockStoreNames(page)).toEqual(['Foam Depot'])
  })

  test('"Keep going" in the leave dialog stays on the URL step with the address intact', async ({page}) => {
    await signInAs(page, 'user')
    await page.goto('/stores/add')
    await urlField(page).fill('cosplay-fabrics.example.org')
    await page.getByRole('link', {name: 'Cancel'}).click()
    await page.getByRole('dialog', {name: "You'll lose this address"}).getByRole('button', {name: 'Keep going'}).click()

    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page).toHaveURL('/stores/add')
    await expect(urlField(page)).toHaveValue('cosplay-fabrics.example.org')
  })

  test('Cancel on an empty URL step leaves without asking', async ({page}) => {
    await signInAs(page, 'user')
    await page.goto('/stores/add')
    await page.getByRole('link', {name: 'Cancel'}).click()

    await expect(page).toHaveURL('/stores')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('an address the lookup cannot read offers to continue without details', async ({page}) => {
    await signInAs(page, 'user')
    await page.goto('/stores/add')
    await page.evaluate(() => window.__E2E_MOCK__!.setFlags({forceUrlMetadataFailure: true}))
    await urlField(page).fill('unreachable.example.org')
    await page.getByRole('button', {name: 'Look Up'}).click()

    await expect(page.getByText("Website couldn't be reached")).toBeVisible()
    await page.getByRole('button', {name: 'Continue anyway'}).click()
    await expect(nameField(page)).toHaveValue('')
  })
})

test.describe('add a store: the editor', () => {
  const missing = [
    {
      title: 'a name',
      prepare: (page: Page) => fillEditor(page, {name: '', tags: ['Fabric'], payments: ['iDEAL']}),
      message: 'Please enter a store name.',
    },
    {
      title: 'a tag',
      prepare: (page: Page) => fillEditor(page, {payments: ['iDEAL']}),
      message: 'Please select at least one material.',
    },
    {
      title: 'a payment method',
      prepare: (page: Page) => fillEditor(page, {tags: ['Fabric']}),
      message: 'Please select at least one payment method.',
    },
  ]
  for (const {title, prepare, message} of missing) {
    test(`saving without ${title} shows "${message}" and creates nothing`, async ({page}) => {
      await signInAs(page, 'user')
      await lookUpUrl(page, 'cosplay-fabrics.example.org')
      await prepare(page)
      await saveButton(page).click()
      await page.getByRole('dialog', {name: /Publish/}).getByRole('button', {name: /^Publish/}).click()

      await expect(page.getByText(message)).toBeVisible()
      await expect(page).toHaveURL('/stores/add')
      expect(await mockStoreNames(page)).toEqual(['Foam Depot'])
    })
  }

  test('an error message disappears as soon as the field is fixed', async ({page}) => {
    await signInAs(page, 'user')
    await lookUpUrl(page, 'cosplay-fabrics.example.org')
    await fillEditor(page, {payments: ['iDEAL']})
    await saveButton(page).click()
    await page.getByRole('dialog', {name: /Publish/}).getByRole('button', {name: /^Publish/}).click()
    await expect(page.getByText('Please select at least one material.')).toBeVisible()

    await fillEditor(page, {tags: ['Fabric']})
    await expect(page.getByText('Please select at least one material.')).toHaveCount(0)
  })

  test('a missing tag is created from the form, selected, and saved on the store', async ({page}) => {
    await signInAs(page, 'user')
    await lookUpUrl(page, 'cosplay-fabrics.example.org')
    await fillEditor(page, {newTags: ['Cosplay Armor'], payments: ['iDEAL']})
    await expect(page.getByText('1 selected')).toBeVisible()
    await saveButton(page).click()
    await page.getByRole('dialog', {name: /Publish/}).getByRole('button', {name: /^Publish/}).click()

    await expect(page).toHaveURL(/\/stores\/[\w-]+$/)
    await expect(page.getByRole('listitem').filter({hasText: /^Cosplay Armor$/})).toBeVisible()
  })

  test('the overview card follows the choices made in the form', async ({page}) => {
    await signInAs(page, 'user')
    await lookUpUrl(page, 'cosplay-fabrics.example.org')
    await fillEditor(page, {name: 'Overview Shop', tags: ['Fabric'], priceRange: 'Budget', shipFrom: ['US'], payments: ['PayPal']})

    const overview = page.getByRole('region', {name: 'Overview'})
    await expect(overview).toMatchAriaSnapshot(`
      - term: Store Name
      - definition: Overview Shop
      - term: What do they sell?
      - definition: Fabric
      - term: Price Range
      - definition: Budget
      - term: Ships From
      - definition: US
      - term: Payment methods
      - definition: PayPal
    `)
  })

  test('The Netherlands or Belgium selects EU and locks it until both are off', async ({page}) => {
    await signInAs(page, 'user')
    await lookUpUrl(page, 'cosplay-fabrics.example.org')
    const option = (name: string) => page.getByRole('listbox', {name: 'Ships From'}).getByRole('option', {name, exact: true})
    const eu = option('EU')

    await option('The Netherlands').click()
    await option('Belgium').click()
    await expect(eu).toHaveAttribute('aria-selected', 'true')
    await expect(eu).toHaveAttribute('aria-disabled', 'true')

    // Locked: neither a click nor the keyboard takes it off.
    await eu.click({force: true})
    await expect(eu).toHaveAttribute('aria-selected', 'true')
    await expect(eu).toHaveClass(/v-chip--selected/)
    await eu.press('Enter')
    await expect(eu).toHaveAttribute('aria-selected', 'true')

    await option('The Netherlands').click()
    await expect(eu).toHaveAttribute('aria-disabled', 'true')

    // Both off: EU stays selected, but can be taken off again.
    await option('Belgium').click()
    await expect(eu).not.toHaveAttribute('aria-disabled')
    await expect(eu).toHaveAttribute('aria-selected', 'true')
    await eu.click()
    await expect(eu).toHaveAttribute('aria-selected', 'false')
  })

  test('leaving the editor with the back button returns to the list without creating a store', async ({page}) => {
    await signInAs(page, 'user')
    await lookUpUrl(page, 'cosplay-fabrics.example.org')
    await fillEditor(page, {name: 'Never saved', tags: ['Fabric'], payments: ['iDEAL']})
    // There is no X / Cancel any more: the work autosaves as a draft, so "leave" is just the back button.
    await expect(page.getByRole('button', {name: 'Cancel'})).toHaveCount(0)
    await expect(page.getByRole('link', {name: 'Cancel'})).toHaveCount(0)
    await page.getByRole('link', {name: 'Back to Stores'}).click()

    await expect(page).toHaveURL('/stores')
    await expect(storeCard(page, 'Foam Depot')).toBeVisible()
    await expect(page.getByRole('link', {name: /Never saved/})).toHaveCount(0)
    expect(await mockStoreNames(page)).toEqual(['Foam Depot'])
  })
})

/** The steps of "add a store, then see it everywhere" that members and moderators share. */
async function expectDetailShowsEntered(page: Page) {
  await expect(mainArea(page).getByText(FULL_STORE.description)).toBeVisible()
  // The website: the address in the header and the "Visit" button both point at the completed URL.
  await expect(page.getByRole('link', {name: FULL_STORE_DOMAIN, exact: true})).toHaveAttribute('href', FULL_STORE_URL)
  await expect(page.getByRole('link', {name: `Visit ${FULL_STORE_DOMAIN}`})).toHaveAttribute('href', FULL_STORE_URL)
  // Tags: the existing one and the one created in the form.
  await expect(page.getByRole('listitem').filter({hasText: /^Fabric$/})).toBeVisible()
  await expect(page.getByRole('listitem').filter({hasText: /^Cosplay Armor$/})).toBeVisible()
  await expectFacts(page, {
    'Price Range': 'Premium',
    'Shipping Time': 'Next day',
    'Ships From': 'EU, China',
    'Payment methods': 'iDEAL, PayPal',
    'Customer service language': 'English, Dutch',
  })
}

async function expectNewStoreInList(page: Page) {
  await goToStoresList(page)
  const card = storeCard(page, /Satin & Silk Atelier/)
  await expect(card).toBeVisible()
  await expect(card).toContainText(FULL_STORE_URL)
  await expect(card).toContainText(FULL_STORE.description)
  await expect(card).toContainText('Premium')
  await expect(card).toContainText('Next day')
  await expect(card).toContainText('Ships from: EU, China')
  await expect(card).toContainText('Cosplay Armor')
  await expect(card).toHaveAttribute('href', /\/stores\/[\w-]+$/)
  // The other stores are still there.
  await expect(storeCard(page, 'Foam Depot')).toBeVisible()
}

/** On the stores list: the tag created in the form finds the new store only, the existing tag finds both. Leaves the filter off. */
async function expectNewStoreByTagFilter(page: Page) {
  await toggleFilter(page, 'Materials', 'Cosplay Armor')
  await expect(storeCard(page, /Satin & Silk Atelier/)).toBeVisible()
  await expect(page.getByRole('link', {name: /Foam Depot/})).toHaveCount(0)
  await toggleFilter(page, 'Materials', 'Cosplay Armor', false)

  // The tag that already existed finds both stores.
  await toggleFilter(page, 'Materials', 'Fabric')
  await expect(storeCard(page, /Satin & Silk Atelier/)).toBeVisible()
  await expect(storeCard(page, 'Foam Depot')).toBeVisible()
  await toggleFilter(page, 'Materials', 'Fabric', false)
}

test.describe('a member adds a store', () => {
  test('a member adds a store and finds it in the stores list @smoke', async ({page}) => {
    await signInAs(page, 'user')
    await page.goto('/stores')
    await page.getByRole('link', {name: 'Add Store'}).click()
    await urlField(page).fill('cosplay-fabrics.example.org')
    await page.getByRole('button', {name: 'Look Up'}).click()
    await nameField(page).fill('Smoke Test Fabrics')
    await page.getByRole('option', {name: 'Fabric', exact: true}).click()
    await page.getByRole('option', {name: 'iDEAL', exact: true}).click()
    await saveButton(page).click()
    await page.getByRole('dialog', {name: /Publish/}).getByRole('button', {name: /^Publish/}).click()

    await expect(page.getByText('Published', {exact: true}).first()).toBeVisible()
    await expect(page.getByRole('heading', {level: 1, name: 'Smoke Test Fabrics'})).toBeVisible()
    await goToStoresList(page)
    await expect(storeCard(page, /Smoke Test Fabrics/)).toBeVisible()
  })

  // One flow, one add: the store is created once and then looked for everywhere it should show up.
  test('a member adds a store: the detail page, the list, search, filters and the profile all show it (user)', async ({page}) => {
    await signInAs(page, 'user')
    await addStoreViaUi(page, FULL_STORE)

    await test.step('the detail page shows exactly what was entered', () => expectDetailShowsEntered(page))

    await test.step('the new store is credited to its author', async () => {
      await expect(page.getByRole('heading', {name: 'Contributed by Cosplayer'})).toBeVisible()
    })

    await test.step("the new store is on its author's profile", async () => {
      await page.getByRole('link', {name: 'See all tips & stores by Cosplayer'}).click()

      await expect(page).toHaveURL(/\/profile\/(@|%40)cosplayer$/)
      await page.getByRole('tab', {name: /^Stores/}).click()
      await expect(page.getByRole('tab', {name: /^Stores/})).toContainText('1')
      const entry = page.getByRole('link', {name: /Satin & Silk Atelier/})
      await expect(entry).toBeVisible()
      await entry.click()
      await expect(page.getByRole('heading', {level: 1, name: FULL_STORE.name})).toBeVisible()
    })

    await test.step('the stores list shows its name, address, facts and tags', () => expectNewStoreInList(page))

    await test.step('search finds it on its name and on its description, and other stores are not found', async () => {
      const search = page.getByRole('textbox', {name: 'Search stores'})
      await search.fill('satin & silk')
      await expect(storeCard(page, /Satin & Silk Atelier/)).toBeVisible()
      await expect(page.getByRole('link', {name: /Foam Depot/})).toHaveCount(0)

      await search.fill('shipped fast')
      await expect(storeCard(page, /Satin & Silk Atelier/)).toBeVisible()

      await search.fill('zzz-no-such-store')
      await expect(page.getByRole('link', {name: /Satin & Silk Atelier/})).toHaveCount(0)
      await expect(page.getByText('No stores match your filters.')).toBeVisible()

      await search.fill('')
      await expect(storeCard(page, 'Foam Depot')).toBeVisible()
    })

    await test.step('the tag filter finds it, including a tag created in the form', () => expectNewStoreByTagFilter(page))

    await test.step('the price filter finds it', async () => {
      await toggleFilter(page, 'Price Range', 'Premium')
      await expect(storeCard(page, /Satin & Silk Atelier/)).toBeVisible()
      await expect(page.getByRole('link', {name: /Foam Depot/})).toHaveCount(0)
      await toggleFilter(page, 'Price Range', 'Premium', false)
    })

    await test.step('"My Stores" lists it', async () => {
      await toggleFilter(page, 'Quick filters', 'My Stores')
      await expect(storeCard(page, /Satin & Silk Atelier/)).toBeVisible()
      await expect(page.getByRole('link', {name: /Foam Depot/})).toHaveCount(0)
    })
  })

  test('a moderator adds a store: the detail page, the list and the tag filter show it (moderator)', async ({page}) => {
    await signInAs(page, 'moderator')
    await addStoreViaUi(page, FULL_STORE)

    await test.step('the detail page shows exactly what was entered', () => expectDetailShowsEntered(page))
    await test.step('the stores list shows its name, address, facts and tags', () => expectNewStoreInList(page))
    await test.step('the tag filter finds it, including a tag created in the form', () => expectNewStoreByTagFilter(page))
  })

  test('optional facts that were left empty are not shown on the detail page', async ({page}) => {
    await signInAs(page, 'user')
    await addStoreViaUi(page, {url: 'plain-shop.example.org', name: 'Plain Shop', tags: ['Fabric'], payments: ['iDEAL']})

    await expectFacts(page, {'Payment methods': 'iDEAL'})
    for (const label of ['Price Range', 'Shipping Time', 'Ships From', 'Customer service language']) {
      await expectNoFact(page, label)
    }
  })

  test('admin can add a store as well', async ({page}) => {
    await signInAs(page, 'admin')
    await addStoreViaUi(page, {url: 'staff-shop.example.org', name: 'Staff Shop', tags: ['Fabric'], payments: ['iDEAL']})

    await expect(page.getByRole('heading', {level: 1, name: 'Staff Shop'})).toBeVisible()
    await goToStoresList(page)
    await expect(storeCard(page, /Staff Shop/)).toBeVisible()
  })
})

test.describe('who can add a store', () => {
  test('a guest is sent to sign in when adding a store @smoke', async ({page}) => {
    await signInAs(page, 'guest')
    await page.goto('/stores/add')

    await expect(page).toHaveURL(/\/login\?redirect=\/stores\/add/)
    await expect(page.getByRole('button', {name: 'Continue with Google'})).toBeVisible()
    await expect(urlField(page)).toHaveCount(0)
  })

  test('a guest sees no "Add Store" button on the stores list', async ({page}) => {
    await signInAs(page, 'guest')
    await page.goto('/stores')

    await expect(storeCard(page, 'Foam Depot')).toBeVisible()
    await expect(page.getByRole('link', {name: 'Add Store'})).toHaveCount(0)
  })

  test('a signed-in member sees the "Add Store" button on the stores list and it opens the form', async ({page}) => {
    await signInAs(page, 'user')
    await page.goto('/stores')
    await page.getByRole('link', {name: 'Add Store'}).click()

    await expect(page).toHaveURL('/stores/add')
    await expect(urlField(page)).toBeVisible()
  })

  test('after signing in from the redirect, the visitor lands on the add form', async ({page}) => {
    await signInAs(page, 'guest')
    await page.goto('/stores/add')
    await expect(page).toHaveURL(/\/login\?redirect=\/stores\/add/)
    await page.getByRole('textbox', {name: 'Username or email'}).fill('admin')
    await page.getByRole('textbox', {name: 'Password'}).fill('Password123!')
    await page.getByRole('textbox', {name: 'Password'}).press('Enter')

    await expect(page).toHaveURL('/stores/add')
    await expect(urlField(page)).toBeVisible()
  })
})

test.describe('edit a store', () => {
  test.beforeEach(async ({page}) => {
    await seedStores(page)
  })

  test('the owner opens the editor from the store menu and finds every saved value in it', async ({page}) => {
    await signInAs(page, 'user')
    await openStoreDetail(page, OWN_STORE.id, OWN_STORE.name)
    await openStoreMenu(page)
    await menuEdit(page).click()

    await expect(page).toHaveURL(`/stores/${OWN_STORE.id}/edit`)
    await expect(page.getByRole('heading', {level: 1, name: 'Edit Store'})).toBeVisible()
    await expect(urlField(page)).toHaveValue(OWN_STORE.url)
    await expect(nameField(page)).toHaveValue(OWN_STORE.name)
    await expect(descriptionField(page)).toHaveText(OWN_STORE.description)
    await expect(page.getByRole('option', {name: 'Fabric', exact: true})).toHaveAttribute('aria-selected', 'true')
    const selected = (group: string, label: string) =>
      page.getByRole('listbox', {name: group}).getByRole('option', {name: label, exact: true})
    await expect(selected('Price Range', 'Budget')).toHaveAttribute('aria-selected', 'true')
    await expect(selected('Shipping Time', 'Several days')).toHaveAttribute('aria-selected', 'true')
    await expect(selected('Ships From', 'EU')).toHaveAttribute('aria-selected', 'true')
    await expect(selected('Payment methods *', 'iDEAL')).toHaveAttribute('aria-selected', 'true')
    await expect(selected('Customer service language', 'English')).toHaveAttribute('aria-selected', 'true')
    await expect(selected('Price Range', 'Premium')).toHaveAttribute('aria-selected', 'false')
  })

  // One flow per persona: open the editor, see that there is nothing to publish yet, change a few things, publish, and check that
  // what changed shows everywhere and what did not change stayed as it was.
  for (const persona of ['user', 'moderator'] as const) {
    test(`editing a store: nothing to publish until something changes, then only the changed values change (${persona})`, async ({page}) => {
      await signInAs(page, persona)
      await page.goto(`/stores/${OWN_STORE.id}/edit`)
      await expect(nameField(page)).toHaveValue(OWN_STORE.name)

      await test.step('nothing changed: publishing is not offered and nothing is saved', async () => {
        // Nothing changed, so there is nothing to publish: the button waits for a change and no draft is written.
        await expect(saveButton(page)).toBeDisabled()
        await page.waitForTimeout(3500) // longer than the autosave delay
        expect(await mockStoreNames(page)).toEqual(expect.arrayContaining([OWN_STORE.name]))
        expect(await page.evaluate(() => window.__E2E_MOCK__?.getState().data.recordsByModel.Draft ?? [])).toHaveLength(0)
      })

      await fillEditor(page, {
        name: 'Cosplayer Fabrics & Foam',
        description: 'Now also selling foam',
        priceRange: 'Premium',
        shippingTime: 'Next day',
        payments: ['PayPal'],
        newTags: ['Worbla'],
      })
      await saveButton(page).click()
      await page.getByRole('dialog', {name: /Publish/}).getByRole('button', {name: /^Publish/}).click()

      await test.step('the changed values show on the detail page', async () => {
        await expect(page.getByText('Published', {exact: true}).first()).toBeVisible()
        await expectOnDetail(page, 'Cosplayer Fabrics & Foam', '/stores/cosplayer-fabrics-foam')
        await expect(mainArea(page).getByText('Now also selling foam')).toBeVisible()
        await expect(mainArea(page).getByText(OWN_STORE.description)).toHaveCount(0)
        await expect(page.getByRole('listitem').filter({hasText: /^Worbla$/})).toBeVisible()
        await expectFacts(page, {
          'Price Range': 'Premium',
          'Shipping Time': 'Next day',
          'Payment methods': 'iDEAL, PayPal',
        })
      })

      await test.step('what was not changed stays as it was', async () => {
        await expect(page.getByRole('link', {name: OWN_STORE.domain, exact: true})).toHaveAttribute('href', OWN_STORE.url)
        await expect(page.getByRole('listitem').filter({hasText: /^Fabric$/})).toBeVisible()
        await expectFacts(page, {'Ships From': 'EU', 'Customer service language': 'English'})
      })

      await test.step('the list shows the new name and the old one is gone', async () => {
        await goToStoresList(page)
        await expect(storeCard(page, /Cosplayer Fabrics & Foam/)).toBeVisible()
        await expect(page.getByRole('link', {name: /Cosplayer Fabrics Satin/})).toHaveCount(0)
      })
    })
  }

  test('the website address can be changed and an optional choice cleared, and the detail page shows both', async ({page}) => {
    await signInAs(page, 'user')
    await page.goto(`/stores/${OWN_STORE.id}/edit`)
    await expect(nameField(page)).toHaveValue(OWN_STORE.name)
    await urlField(page).fill('https://moved-shop.example.org')
    // "Ships From" is a multi-select: clicking the selected chip again deselects it. The flag icons load a moment after
    // the page opens and swap their content, which swallows a click that lands exactly then: retry until it took.
    const eu = page.getByRole('listbox', {name: 'Ships From'}).getByRole('option', {name: 'EU', exact: true})
    await expect(async () => {
      if ((await eu.getAttribute('aria-selected')) === 'true') await eu.click()
      await expect(eu).toHaveAttribute('aria-selected', 'false', {timeout: 1500})
    }).toPass({timeout: 10_000})
    await saveButton(page).click()
    await page.getByRole('dialog', {name: /Publish/}).getByRole('button', {name: /^Publish/}).click()

    await expect(page.getByRole('link', {name: 'moved-shop.example.org', exact: true})).toHaveAttribute('href', 'https://moved-shop.example.org')
    await expect(page.getByRole('link', {name: OWN_STORE.domain})).toHaveCount(0)
    await expect(page.getByRole('heading', {level: 1, name: OWN_STORE.name})).toBeVisible()
    await expectNoFact(page, 'Ships From')
    await expectFacts(page, {'Price Range': 'Budget'})
  })

  const invalidEdits = [
    {title: 'an empty name', change: (page: Page) => nameField(page).fill(''), message: 'Please enter a store name.'},
    {
      title: 'no tag left',
      change: (page: Page) => page.getByRole('option', {name: 'Fabric', exact: true}).click(),
      message: 'Please select at least one material.',
    },
    {
      title: 'no payment method left',
      change: (page: Page) => page.getByRole('listbox', {name: 'Payment methods *'}).getByRole('option', {name: 'iDEAL', exact: true}).click(),
      message: 'Please select at least one payment method.',
    },
  ]
  for (const {title, change, message} of invalidEdits) {
    test(`saving ${title} shows "${message}" and the stored store is unchanged`, async ({page}) => {
      await signInAs(page, 'user')
      await page.goto(`/stores/${OWN_STORE.id}/edit`)
      await expect(nameField(page)).toHaveValue(OWN_STORE.name)
      await change(page)
      await saveButton(page).click()
      await page.getByRole('dialog', {name: /Publish/}).getByRole('button', {name: /^Publish/}).click()

      await expect(page.getByText(message)).toBeVisible()
      await expect(page).toHaveURL(`/stores/${OWN_STORE.id}/edit`)
      expect(await mockStoreNames(page)).toContain(OWN_STORE.name)
    })
  }

  test('leaving with unsaved changes asks; discarding returns to the old values and keeps the live store untouched', async ({page}) => {
    await signInAs(page, 'user')
    await openStoreDetail(page, OWN_STORE.id, OWN_STORE.name)
    await openStoreMenu(page)
    await menuEdit(page).click()
    await expect(nameField(page)).toHaveValue(OWN_STORE.name)
    await fillEditor(page, {name: 'Changed but not saved', priceRange: 'Premium'})
    await page.getByRole('button', {name: 'Back', exact: true}).click()

    // The changes were autosaved as a draft, so leaving asks what to do with them (three ways: keep, keep editing, discard).
    await expect(page.getByRole('dialog', {name: 'You have unpublished changes'})).toBeVisible()
    const dialog = page.getByRole('dialog') // its title changes to "Discard your changes for good?" after the first click
    await dialog.getByRole('button', {name: 'Discard changes'}).click()
    await dialog.getByRole('button', {name: 'Yes, discard'}).click()

    await expect(page).toHaveURL(`/stores/${OWN_STORE.id}`)
    await expect(page.getByRole('heading', {level: 1, name: OWN_STORE.name})).toBeVisible()
    await expectFacts(page, {'Price Range': 'Budget'})
    expect(await mockStoreNames(page)).not.toContain('Changed but not saved')
  })

  test('the Back button leaves the editor without changing the published store', async ({page}) => {
    await signInAs(page, 'user')
    await openStoreDetail(page, OWN_STORE.id, OWN_STORE.name)
    await openStoreMenu(page)
    await menuEdit(page).click()
    await expect(nameField(page)).toHaveValue(OWN_STORE.name)
    await fillEditor(page, {name: 'Changed but not saved'})
    // Wait for the autosave: the leave guard only asks once the changes are a draft, so clicking earlier is a race.
    await expect(page.getByText(/Draft changes saved/)).toBeVisible()
    await page.getByRole('button', {name: 'Back', exact: true}).click()

    await expect(page.getByRole('dialog', {name: 'You have unpublished changes'})).toBeVisible()
    await page.getByRole('dialog').getByRole('button', {name: 'Keep draft'}).click()

    await expect(page).toHaveURL(`/stores/${OWN_STORE.id}`)
    await expect(page.getByRole('heading', {level: 1, name: OWN_STORE.name})).toBeVisible()
    expect(await mockStoreNames(page)).not.toContain('Changed but not saved')
  })

  test('a store that does not exist sends the editor back to the stores list', async ({page}) => {
    await signInAs(page, 'user')
    await page.goto('/stores/store-does-not-exist/edit')

    await expect(page).toHaveURL('/stores')
    await expect(nameField(page)).toHaveCount(0)
  })
})

test.describe('who can edit a store', () => {
  test.beforeEach(async ({page}) => {
    await seedStores(page)
  })

  test('a guest is sent to sign in when opening the edit page', async ({page}) => {
    await signInAs(page, 'guest')
    await page.goto(`/stores/${OWN_STORE.id}/edit`)

    await expect(page).toHaveURL(new RegExp(`/login\\?redirect=/stores/${OWN_STORE.id}/edit`))
    await expect(nameField(page)).toHaveCount(0)
  })

  // A member who does not own the store never gets the editor. The app either answers /403 (route guard) or sends
  // the visitor back to the store's page (edit page's own ownership check); both keep the form away from them.
  const notOwners: {persona: Persona; storeId: string; name: string}[] = [
    {persona: 'user2', storeId: OWN_STORE.id, name: OWN_STORE.name},
    {persona: 'user', storeId: OTHER_STORE.id, name: OTHER_STORE.name},
  ]
  for (const {persona, storeId, name} of notOwners) {
    test(`${persona} cannot open the editor of a store they did not add (${name})`, async ({page}) => {
      await signInAs(page, persona)
      await page.goto(`/stores/${storeId}/edit`)

      await expect(page).toHaveURL(new RegExp(`/(403|stores/${storeId})$`))
      await expect(nameField(page)).toHaveCount(0)
      await expect(saveButton(page)).toHaveCount(0)
    })
  }

  test('a member cannot change a store they did not add: its menu only offers Report and Suggest a change', async ({page}) => {
    await signInAs(page, 'user')
    await openStoreDetail(page, OTHER_STORE.id, OTHER_STORE.name)

    await expectMenuWithoutEditOrDelete(page)
  })

  test('a guest gets no menu at all on a store they did not add (nothing to offer: no Report, Edit or Delete)', async ({page}) => {
    await signInAs(page, 'guest')
    await openStoreDetail(page, OWN_STORE.id, OWN_STORE.name)

    await expect(storeMenuButton(page)).toHaveCount(0)
  })

  test('user2 sees no Edit or Delete on a store they did not add', async ({page}) => {
    await signInAs(page, 'user2')
    await openStoreDetail(page, OWN_STORE.id, OWN_STORE.name)

    await expectMenuWithoutEditOrDelete(page)
  })

  for (const persona of ['user', 'moderator', 'admin'] as const) {
    test(`${persona} sees Edit and Delete on ${persona === 'user' ? 'their own' : 'someone else\'s'} store`, async ({page}) => {
      await signInAs(page, persona)
      await openStoreDetail(page, OWN_STORE.id, OWN_STORE.name)
      await openStoreMenu(page)

      await expect(menuEdit(page)).toBeVisible()
      await expect(menuDelete(page)).toBeVisible()
    })
  }

  test('the owner is not offered the staff-only "Retake Screenshot"', async ({page}) => {
    await signInAs(page, 'user')
    await openStoreDetail(page, OWN_STORE.id, OWN_STORE.name)
    await openStoreMenu(page)

    await expect(menuEdit(page)).toBeVisible()
    await expect(menuRetakeScreenshot(page)).toHaveCount(0)
  })

  for (const persona of ['moderator', 'admin'] as const) {
    test(`${persona} can edit a store someone else added and the change is saved`, async ({page}) => {
      await signInAs(page, persona)
      await openStoreDetail(page, OWN_STORE.id, OWN_STORE.name)
      await openStoreMenu(page)
      await menuEdit(page).click()

      await expect(page).toHaveURL(`/stores/${OWN_STORE.id}/edit`)
      await expect(nameField(page)).toHaveValue(OWN_STORE.name)
      await fillEditor(page, {name: `Fixed by ${persona}`})
      await saveButton(page).click()
      await page.getByRole('dialog', {name: /Publish/}).getByRole('button', {name: /^Publish/}).click()

      await expect(page.getByRole('heading', {level: 1, name: `Fixed by ${persona}`})).toBeVisible()
      // The store still belongs to its author.
      await expect(page.getByRole('heading', {name: 'Contributed by Cosplayer'})).toBeVisible()
    })
  }

  test('the author stays the author when a moderator edits the store', async ({page}) => {
    await signInAs(page, 'moderator')
    await page.goto(`/stores/${OWN_STORE.id}/edit`)
    await expect(nameField(page)).toHaveValue(OWN_STORE.name)
    await fillEditor(page, {name: 'Moderated'})
    await saveButton(page).click()
    await page.getByRole('dialog', {name: /Publish/}).getByRole('button', {name: /^Publish/}).click()
    await page.getByRole('link', {name: 'See all tips & stores by Cosplayer'}).click()
    await page.getByRole('tab', {name: /^Stores/}).click()

    await expect(page.getByRole('link', {name: 'Moderated Satin and cotton for costumes'})).toBeVisible()
  })
})

test.describe('delete a store', () => {
  test.beforeEach(async ({page}) => {
    await seedStores(page)
  })

  test('the owner deletes their store after confirming, and it is gone from the list', async ({page}) => {
    await signInAs(page, 'user')
    await openStoreDetail(page, OWN_STORE.id, OWN_STORE.name)
    await openStoreMenu(page)
    await menuDelete(page).click()

    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Are you sure you want to delete this store?')
    await dialog.getByRole('button', {name: 'Delete'}).click()

    await expect(page.getByText('Store deleted successfully')).toBeVisible()
    await expect(page).toHaveURL('/stores')
    await expect(storeCard(page, 'Foam Depot')).toBeVisible()
    await expect(page.getByRole('link', {name: new RegExp(OWN_STORE.name)})).toHaveCount(0)
    expect(await mockStoreNames(page)).not.toContain(OWN_STORE.name)
  })

  test('cancelling the confirmation keeps the store', async ({page}) => {
    await signInAs(page, 'user')
    await openStoreDetail(page, OWN_STORE.id, OWN_STORE.name)
    await openStoreMenu(page)
    await menuDelete(page).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', {name: 'Cancel'}).click()

    await expect(dialog).toHaveCount(0)
    // The "..." menu stays open behind the dialog (it holds it). Close it, or it can cover the navigation links.
    await page.keyboard.press('Escape')
    await expect(storeMenuButton(page)).toBeVisible()
    await expect(page).toHaveURL(`/stores/${OWN_STORE.id}`)
    expect(await mockStoreNames(page)).toContain(OWN_STORE.name)
    await goToStoresList(page)
    await expect(storeCard(page, new RegExp(OWN_STORE.name))).toBeVisible()
  })

  test('a deleted store is no longer found by search and its page says it does not exist', async ({page}) => {
    await signInAs(page, 'user')
    await openStoreDetail(page, OWN_STORE.id, OWN_STORE.name)
    await openStoreMenu(page)
    await menuDelete(page).click()
    await page.getByRole('dialog').getByRole('button', {name: 'Delete'}).click()
    await expect(page).toHaveURL('/stores')

    await page.getByRole('textbox', {name: 'Search stores'}).fill('Cosplayer Fabrics')
    await expect(page.getByText('No stores match your filters.')).toBeVisible()

    // Browser back is an in-app navigation (a full load would reset the mock).
    await page.goBack()
    await expect(page).toHaveURL(`/stores/${OWN_STORE.id}`)
    await expect(page.getByRole('heading', {level: 1, name: NOT_FOUND_TITLE})).toBeVisible()
  })

  for (const persona of ['moderator', 'admin'] as const) {
    test(`${persona} can delete a store someone else added`, async ({page}) => {
      await signInAs(page, persona)
      await openStoreDetail(page, OWN_STORE.id, OWN_STORE.name)
      await openStoreMenu(page)
      await menuDelete(page).click()
      await page.getByRole('dialog').getByRole('button', {name: 'Delete'}).click()

      await expect(page).toHaveURL('/stores')
      await expect(storeCard(page, 'Foam Depot')).toBeVisible()
      await expect(page.getByRole('link', {name: new RegExp(OWN_STORE.name)})).toHaveCount(0)
    })
  }

  test('a member who added the store in this session can delete it again', async ({page}) => {
    await signInAs(page, 'user')
    const path = await addStoreViaUi(page, {url: 'short-lived.example.org', name: 'Short Lived Shop', tags: ['Fabric'], payments: ['iDEAL']})
    await expect(page).toHaveURL(path)
    await openStoreMenu(page)
    await menuDelete(page).click()
    await page.getByRole('dialog').getByRole('button', {name: 'Delete'}).click()

    await expect(page).toHaveURL('/stores')
    await expect(page.getByRole('link', {name: /Short Lived Shop/})).toHaveCount(0)
  })
})

test.describe('recommend and favourite a store', () => {
  test('a member recommends a store, sees the count and can take the vote back', async ({page}) => {
    await seedStores(page)
    await signInAs(page, 'user')
    await openStoreDetail(page, OTHER_STORE.id, OTHER_STORE.name)

    const recommend = page.getByRole('button', {name: /^Recommended/})
    await expect(recommend).toHaveText(/Recommended \(0\)/)
    await recommend.click()
    await expect(recommend).toHaveText(/Recommended \(1\)/)
    await expect(recommend).toHaveAttribute('aria-pressed', 'true')

    await recommend.click()
    await expect(recommend).toHaveText(/Recommended \(0\)/)
    await expect(recommend).toHaveAttribute('aria-pressed', 'false')
  })

  test('a member can switch from recommending to not recommending', async ({page}) => {
    await seedStores(page)
    await signInAs(page, 'user')
    await openStoreDetail(page, OTHER_STORE.id, OTHER_STORE.name)
    await page.getByRole('button', {name: /^Recommended/}).click()
    await expect(page.getByRole('button', {name: /^Recommended/})).toHaveText(/\(1\)/)
    await page.getByRole('button', {name: /^Not recommended/}).click()

    await expect(page.getByRole('button', {name: /^Not recommended/})).toHaveText(/Not recommended \(1\)/)
    await expect(page.getByRole('button', {name: /^Recommended/})).toHaveText(/Recommended \(0\)/)
  })

  test('a guest who presses Recommended is told to sign in and no vote is counted', async ({page}) => {
    await seedStores(page)
    await signInAs(page, 'guest')
    await openStoreDetail(page, OTHER_STORE.id, OTHER_STORE.name)
    await page.getByRole('button', {name: /^Recommended/}).click()

    await expect(page.getByText('You must be signed in to do that.')).toBeVisible()
    await expect(page.getByRole('button', {name: /^Recommended/})).toHaveText(/Recommended \(0\)/)
  })

  test('a member favourites a store from its detail page and then finds it under "My Favourites"', async ({page}) => {
    await seedStores(page)
    await signInAs(page, 'user')
    await openStoreDetail(page, OTHER_STORE.id, OTHER_STORE.name)
    await mainArea(page).getByRole('button', {name: /Add to Favourites/}).click()
    await expect(mainArea(page).getByRole('button', {name: /Remove from Favourites/})).toBeVisible()

    await goToStoresList(page)
    await toggleFilter(page, 'Quick filters', 'My Favourites')
    await expect(storeCard(page, new RegExp(OTHER_STORE.name))).toBeVisible()
    await expect(page.getByRole('link', {name: /Foam Depot/})).toHaveCount(0)
  })

  test('a store a member favourited shows under "My Favourites" and nothing else does', async ({page}) => {
    await seedStores(page, {cosplayerFavouritesOtherStore: true})
    await signInAs(page, 'user')
    await page.goto('/stores')
    await toggleFilter(page, 'Quick filters', 'My Favourites')

    await expect(storeCard(page, new RegExp(OTHER_STORE.name))).toBeVisible()
    await expect(page.getByRole('link', {name: /Foam Depot/})).toHaveCount(0)
    await expect(page.getByRole('link', {name: new RegExp(OWN_STORE.name)})).toHaveCount(0)
  })

  test('favourites are personal: another member has none', async ({page}) => {
    await seedStores(page, {cosplayerFavouritesOtherStore: true})
    await signInAs(page, 'user2')
    await page.goto('/stores')
    await toggleFilter(page, 'Quick filters', 'My Favourites')

    await expect(page.getByText('No stores match your filters.')).toBeVisible()
  })

  test('a guest has no favourite control on a store and no "My Favourites" filter on the list', async ({page}) => {
    await seedStores(page, {cosplayerFavouritesOtherStore: true})
    await signInAs(page, 'guest')
    await openStoreDetail(page, OTHER_STORE.id, OTHER_STORE.name)
    // The only icon-only buttons of the header are the favourite heart (members) and the "..." menu (editors).
    await expect(mainArea(page).getByRole('button', {name: '', exact: true})).toHaveCount(0)

    await page.getByRole('navigation', {name: 'Navigation'}).getByRole('link', {name: 'Stores'}).click()
    await expect(page).toHaveURL('/stores')
    await expect(storeCard(page, new RegExp(OTHER_STORE.name))).toBeVisible()
    await expect(page.getByRole('checkbox', {name: 'My Favourites'})).toHaveCount(0)
    await expect(page.getByRole('checkbox', {name: 'My Stores'})).toHaveCount(0)
  })

  test('a member who is not the owner sees the favourite heart but no Edit or Delete', async ({page}) => {
    await seedStores(page)
    await signInAs(page, 'user')
    await openStoreDetail(page, OTHER_STORE.id, OTHER_STORE.name)

    await expect(mainArea(page).getByRole('button', {name: 'Add to Favourites'})).toHaveCount(1)
    await expectMenuWithoutEditOrDelete(page)
  })
})

test.describe('"My Stores" only lists the stores the member added', () => {
  test('a member sees their own store and not the stores of others', async ({page}) => {
    await seedStores(page)
    await signInAs(page, 'user')
    await page.goto('/stores')
    await toggleFilter(page, 'Quick filters', 'My Stores')

    await expect(storeCard(page, new RegExp(OWN_STORE.name))).toBeVisible()
    await expect(page.getByRole('link', {name: /Foam Depot/})).toHaveCount(0)
    await expect(page.getByRole('link', {name: new RegExp(OTHER_STORE.name)})).toHaveCount(0)
  })
})
