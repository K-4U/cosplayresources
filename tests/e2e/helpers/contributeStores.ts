import {expect, type Locator, type Page} from '@playwright/test'
import {test} from '../fixtures/mock-mode'
import {signInAsPersona, type Persona} from './personas'

/** Ids of the mock users (src/testing/e2e-mock/state.ts), used as the `owner` of seeded stores. */
export const OWNER = {
  user: 'mock-user-editor', // cosplayer
  user2: 'mock-user-other', // maker2
  admin: 'mock-user-admin',
  moderator: 'mock-user-moderator',
} as const

type SeedStore = Record<string, string | string[] | boolean | undefined>

const baseStamp = '2026-02-01T10:00:00.000Z'

/** The store every mock starts with; kept in the seed so the list still has its usual first entry. */
const SEEDED_FOAM_DEPOT: SeedStore = {
  id: 'store-1',
  name: 'Foam Depot',
  url: 'https://example.com/foam-depot',
  description: 'Foam and thermoplastics',
  tagIds: ['st-fabric'],
  owner: OWNER.admin,
  published: true,
  createdAt: '2026-03-01T10:00:00.000Z',
  updatedAt: '2026-03-01T10:00:00.000Z',
}

/** A fully filled in store owned by `cosplayer` (persona `user`). */
export const OWN_STORE = {
  id: 'store-own',
  name: 'Cosplayer Fabrics',
  domain: 'cosplayer-fabrics.example.org',
  url: 'https://cosplayer-fabrics.example.org',
  description: 'Satin and cotton for costumes',
} as const

/** A store owned by `maker2` (persona `user2`), so `user` is "someone else". */
export const OTHER_STORE = {
  id: 'store-other',
  name: 'Maker Two Wigs',
  domain: 'maker-two-wigs.example.org',
  url: 'https://maker-two-wigs.example.org',
  description: 'Heat resistant wigs',
} as const

const seededOwnStore = (): SeedStore => ({
  id: OWN_STORE.id,
  name: OWN_STORE.name,
  url: OWN_STORE.url,
  description: OWN_STORE.description,
  tagIds: ['st-fabric'],
  priceRange: 'budget',
  shippingTime: 'several_days',
  shipFrom: ['eu'],
  paymentMethods: ['ideal'],
  customerServiceLanguages: ['en'],
  owner: OWNER.user,
  published: true,
  createdAt: baseStamp,
  updatedAt: baseStamp,
})

const seededOtherStore = (): SeedStore => ({
  id: OTHER_STORE.id,
  name: OTHER_STORE.name,
  url: OTHER_STORE.url,
  description: OTHER_STORE.description,
  tagIds: ['st-fabric'],
  paymentMethods: ['paypal'],
  owner: OWNER.user2,
  published: true,
  createdAt: '2026-02-02T10:00:00.000Z',
  updatedAt: '2026-02-02T10:00:00.000Z',
})

/**
 * Starts the mock with Foam Depot, `OWN_STORE` (owner: cosplayer) and `OTHER_STORE` (owner: maker2), optionally
 * with `maker2` having favourited nothing and `cosplayer` having favourited `OTHER_STORE`.
 * Must run before the first `page.goto`; the mock state is rebuilt from this seed on every full page load.
 */
export async function seedStores(page: Page, options: {cosplayerFavouritesOtherStore?: boolean} = {}) {
  const seed: {recordsByModel: Record<string, unknown[]>} = {
    recordsByModel: {Store: [SEEDED_FOAM_DEPOT, seededOwnStore(), seededOtherStore()]},
  }
  if (options.cosplayerFavouritesOtherStore) {
    seed.recordsByModel.StoreFavourite = [
      {id: 'fav-1', storeId: OTHER_STORE.id, owner: OWNER.user, createdAt: baseStamp, updatedAt: baseStamp},
    ]
  }
  await page.addInitScript((value) => {
    window.__E2E_MOCK_SEED__ = value as never
  }, seed)
}

const MEMBER_USERNAME = {user: 'cosplayer', user2: 'maker2'} as const

/**
 * Signs in as a persona. For `user` / `user2` it first checks the mock gives that member the `User` group: real
 * Cognito puts every member in it (post-authentication Lambda), and without it the member has no more rights than a
 * guest, so none of the member flows can be exercised. Until the mock does, those tests are skipped as `fixme`.
 */
export async function signInAs(page: Page, persona: Persona) {
  if (persona === 'user' || persona === 'user2') {
    await page.goto('/login')
    const username = MEMBER_USERNAME[persona]
    const inUserGroup = await page.evaluate((name) => {
      const users = Object.values(window.__E2E_MOCK__?.getState().auth.usersById ?? {})
      return users.find((candidate) => candidate.username === name)?.groups.includes('User') ?? false
    }, username)
    test.fixme(!inUserGroup, `NEEDS MOCK: the mock member "${username}" has no Cognito group "User" (state.ts usersById groups: []), so the app treats them as a guest-level user: add groups: ['User'] to the seeded members and to signUp()`)
  }
  await signInAsPersona(page, persona)
}

export interface StoreInput {
  /** Typed into the URL step. */
  url: string
  /** Replaces the prefilled name. */
  name?: string
  /** Replaces the prefilled description. */
  description?: string
  /** Names of existing tags to select. */
  tags?: string[]
  /** Tags that do not exist yet: added from the form. */
  newTags?: string[]
  priceRange?: string
  shippingTime?: string
  shipFrom?: string[]
  payments?: string[]
  languages?: string[]
}

export const urlField = (page: Page) => page.getByRole('textbox', {name: 'Website URL'})
export const nameField = (page: Page) => page.getByRole('textbox', {name: 'Store Name'})
export const descriptionField = (page: Page) => page.getByRole('textbox', {name: 'Description'})
/** The store editor's one action: "Publish" (new store) or "Publish changes" (edit). A new store is a draft until then. */
export const saveButton = (page: Page) => page.getByRole('button', {name: /^Publish/})

/** Opens the add page, types the URL and presses "Look Up"; waits for the editor to show. */
export async function lookUpUrl(page: Page, url: string) {
  await page.goto('/stores/add')
  await urlField(page).fill(url)
  await page.getByRole('button', {name: 'Look Up'}).click()
  await expect(nameField(page)).toBeVisible()
}

/** Fills the editor (add or edit). Only touches the fields that are given. */
export async function fillEditor(page: Page, input: Omit<StoreInput, 'url'>) {
  if (input.name !== undefined) await nameField(page).fill(input.name)
  if (input.description !== undefined) await descriptionField(page).fill(input.description)
  for (const tag of input.tags ?? []) await page.getByRole('option', {name: tag, exact: true}).click()
  for (const tag of input.newTags ?? []) {
    await page.getByRole('textbox', {name: 'Search or add'}).fill(tag)
    await page.getByText(`Add “${tag}”`).click()
    await expect(page.getByRole('option', {name: tag, exact: true})).toHaveAttribute('aria-selected', 'true')
  }
  const pick = async (group: string, labels: string[]) => {
    for (const label of labels) await page.getByRole('listbox', {name: group}).getByRole('option', {name: label, exact: true}).click()
  }
  if (input.priceRange) await pick('Price Range', [input.priceRange])
  if (input.shippingTime) await pick('Shipping Time', [input.shippingTime])
  if (input.shipFrom) await pick('Ships From', input.shipFrom)
  if (input.payments) await pick('Payment methods *', input.payments)
  if (input.languages) await pick('Customer service language', input.languages)
}

/** The whole add flow through the UI; ends on the new store's detail page. Returns its path. */
export async function addStoreViaUi(page: Page, input: StoreInput) {
  await lookUpUrl(page, input.url)
  await fillEditor(page, input)
  await saveButton(page).click()
  await page.getByRole('dialog', {name: /Publish/}).getByRole('button', {name: /^Publish/}).click()
  await expectOnDetail(page, input.name ?? 'Mock title', /\/stores\/[\w-]+$/)
  return new URL(page.url()).pathname
}

/**
 * Waits until the detail page of a store is the only page in the DOM (during a route transition the old and the
 * new view both exist, and texts they share would match twice).
 */
export async function expectOnDetail(page: Page, name: string, url: string | RegExp) {
  await expect(page).toHaveURL(url)
  // The editor leaves the DOM after the URL changes; its description field would double every text match below.
  await expect(page.getByRole('textbox', {name: 'Description'})).toHaveCount(0)
  await expect(page.getByRole('heading', {level: 1})).toHaveCount(1)
  await expect(page.getByRole('heading', {level: 1, name})).toBeVisible()
}

/** What the mock holds right now (not the UI): used only to prove that nothing was created or changed. */
export async function mockStoreNames(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const records = window.__E2E_MOCK__?.getState().data.recordsByModel.Store ?? []
    return records.filter((record) => record.published !== false && !record.deletedAt).map((record) => String(record.name))
  })
}

export const mainArea = (page: Page) => page.getByRole('main')

/**
 * The "..." menu of a store's detail page. It is an icon-only button without an accessible name (see
 * KNOWN_ISSUES.md), so it is found by what it does for a screen reader: a button that has a popup and is closed.
 */
export const storeMenuButton = (page: Page) => mainArea(page).getByRole('button', {expanded: false})

/** What the "..." menu offers. Its items are not exposed as `menuitem`s (a link and plain list items), so find them as such. */
export const menuEdit = (page: Page) => page.getByRole('link', {name: 'Edit', exact: true})
export const menuDelete = (page: Page) => page.getByRole('listitem').filter({hasText: /^Delete$/})
export const menuRetakeScreenshot = (page: Page) => page.getByRole('listitem').filter({hasText: /^Retake Screenshot$/})

/** Opens the "..." menu and waits until it shows. */
export async function openStoreMenu(page: Page) {
  await storeMenuButton(page).click()
  await expect(mainArea(page).getByRole('button', {expanded: true})).toBeVisible()
  await expect(menuEdit(page).or(menuDelete(page)).first()).toBeVisible()
}

/** Opens a store's detail page and waits until it is the loaded page (not the loading spinner). */
export async function openStoreDetail(page: Page, storeId: string, name: string) {
  await page.goto(`/stores/${storeId}`)
  await expect(page.getByRole('heading', {level: 1, name})).toBeVisible()
}

/** The facts of the passport card ("Price Range" -> "Budget", ...). */
export const passportCard = (page: Page) => page.getByRole('complementary')

/** In-app navigation (no reload, so the mock state survives) to the stores list. */
export async function goToStoresList(page: Page) {
  // On a phone the drawer is a closed (inert) overlay behind the hamburger; on desktop the toggle has another label.
  const openMenu = page.getByRole('button', {name: 'Open navigation menu'})
  if (await openMenu.isVisible()) await openMenu.click()
  await page.getByRole('navigation', {name: 'Navigation'}).getByRole('link', {name: 'Stores'}).click()
  await expect(page).toHaveURL('/stores')
  await expect(page.getByRole('heading', {level: 1, name: 'Stores'})).toBeVisible()
}

export const storeCard = (page: Page, name: string | RegExp) =>
  page.getByRole('region', {name: 'Store results'}).getByRole('link', {name}).first()

/**
 * Ticks (or unticks) a filter option of the stores list. The real checkbox is visually hidden and covered by its
 * label, so the visible text is what a user presses.
 */
export async function toggleFilter(page: Page, region: string, option: string, on = true) {
  const box = page.getByRole('region', {name: region}).getByRole('checkbox', {name: option, exact: true})
  if ((await box.isChecked()) === on) return
  await page.getByRole('region', {name: region}).getByText(option, {exact: true}).click()
  if (on) await expect(box).toBeChecked()
  else await expect(box).not.toBeChecked()
}
