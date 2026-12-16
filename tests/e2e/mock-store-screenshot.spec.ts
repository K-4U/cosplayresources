import {expect, test} from './fixtures/mock-mode'
import type {Page} from '@playwright/test'
import {OWNER} from './helpers/contributeStores'
import {gotoInApp, seed, switchPersonaInApp} from './helpers/contributeTips'
import {signInAsPersona, type Persona} from './helpers/personas'
import {mockRows} from './helpers/storeLocations'

/**
 * Removing a store's website screenshot (`brainstorms/2026-12-16-hide-store-screenshot.md`): moderators and admins remove it
 * from the store page's menu with a reason (the file is deleted, nothing takes a new one) and allow it again; the owner and
 * staff read why in a notice, visitors just see a store without a preview; a confirmed `screenshot` report does the same.
 * A full page load wipes the in-memory mock: sign in once, then stay in the page.
 */

const STAMP = '2026-03-01T10:00:00.000Z'
/** Owned by `cosplayer` (persona `user`). */
const SHOP = {id: 'store-shop', name: 'Cosplayer Fabrics'} as const

type Rec = Record<string, unknown>

const store = (extra: Rec = {}): Rec => ({
  id: SHOP.id, name: SHOP.name, url: 'https://shop.example.org', description: 'Satin and cotton for costumes.', tagIds: ['st-fabric'],
  paymentMethods: ['ideal'], owner: OWNER.user, published: true, screenshotKey: `screenshots/${SHOP.id}.jpg`, createdAt: STAMP, updatedAt: STAMP, ...extra,
})

const seedShop = (page: Page, extra: Rec = {}, more: Record<string, Rec[]> = {}) =>
  seed(page, {Store: [store(extra)], Report: [], Suggestion: [], Draft: [], Vote: [], Location: [], ...more})

const liveStore = async (page: Page) => (await mockRows(page, 'Store')).find((row) => row.id === SHOP.id)!
const preview = (page: Page) => page.getByRole('heading', {level: 2, name: 'Website preview'})
const notice = (page: Page) => page.getByText(/The website screenshot of this store has been removed/)
const moreOptions = (page: Page) => page.getByRole('button', {name: 'More options'})

async function openShopAs(page: Page, persona: Persona) {
  if (persona === 'guest') await page.goto(`/stores/${SHOP.id}`)
  else {
    await signInAsPersona(page, persona)
    await gotoInApp(page, `/stores/${SHOP.id}`)
  }
  await expect(page.getByRole('heading', {level: 1, name: SHOP.name})).toBeVisible()
}

test.describe('removing a store screenshot', () => {
  for (const staff of ['moderator', 'admin'] as const) {
    test(`${staff} removes the screenshot with a reason, the owner reads why, ${staff} allows it again`, async ({page}) => {
      await seedShop(page)
      await openShopAs(page, staff)
      await expect(preview(page)).toBeVisible()
      await expect(notice(page)).toHaveCount(0)

      await moreOptions(page).click()
      await page.getByRole('menuitem', {name: 'Remove screenshot'}).or(page.getByText('Remove screenshot', {exact: true})).first().click()
      const dialog = page.getByRole('dialog', {name: 'Remove the website screenshot'})
      await expect(dialog.getByRole('radio', {name: 'Inappropriate content'})).toBeChecked()
      await dialog.getByText('Bad capture (cookie banner, error page, wrong site)', {exact: true}).click()
      await dialog.getByRole('button', {name: 'Remove screenshot'}).click()

      await expect(preview(page)).toHaveCount(0)
      await expect(notice(page)).toContainText('Bad capture (cookie banner, error page, wrong site)')
      const removed = await liveStore(page)
      expect(removed).toMatchObject({screenshotRemovedReason: 'bad_capture'})
      expect(removed.screenshotRemovedAt).toBeTruthy()
      expect(removed.screenshotKey).toBeUndefined()

      // The owner reads why; the menu of a plain owner offers neither remove nor allow.
      await switchPersonaInApp(page, 'user', `/stores/${SHOP.id}`)
      await expect(notice(page)).toBeVisible()
      await expect(preview(page)).toHaveCount(0)
      await expect(page.getByText('Allow screenshot again')).toHaveCount(0)

      await switchPersonaInApp(page, staff, `/stores/${SHOP.id}`)
      await moreOptions(page).click()
      await expect(page.getByText('Retake Screenshot', {exact: true})).toHaveCount(0)
      await page.getByText('Allow screenshot again', {exact: true}).click()

      await expect(notice(page)).toHaveCount(0)
      await expect(preview(page)).toBeVisible()
      expect(await liveStore(page)).toMatchObject({screenshotKey: `screenshots/${SHOP.id}.jpg`})
      expect((await liveStore(page)).screenshotRemovedAt).toBeUndefined()
    })
  }

  test('a visitor sees a store without a preview and no notice; the owner reads why but cannot remove or allow', async ({page}) => {
    await seedShop(page, {screenshotKey: undefined, screenshotRemovedAt: STAMP, screenshotRemovedReason: 'inappropriate'})
    await page.goto(`/stores/${SHOP.id}`)
    await expect(page.getByRole('heading', {level: 1, name: SHOP.name})).toBeVisible()
    await expect(preview(page)).toHaveCount(0)
    await expect(notice(page)).toHaveCount(0)
    await expect(moreOptions(page)).toHaveCount(0)

    await switchPersonaInApp(page, 'user', `/stores/${SHOP.id}`)
    await expect(notice(page)).toContainText('Inappropriate content')
    // The owner's menu is for editing and deleting: removing and allowing a screenshot are staff only.
    await moreOptions(page).click()
    await expect(page.getByText('Edit', {exact: true})).toBeVisible()
    for (const entry of ['Remove screenshot', 'Allow screenshot again']) await expect(page.getByText(entry, {exact: true})).toHaveCount(0)
  })

  test('staff confirming a screenshot report pick a reason; the screenshot is removed', async ({page}) => {
    await seedShop(page, {}, {Report: [{
      id: 'r1', targetModule: 'Store', targetId: SHOP.id, reason: 'screenshot', status: 'open', owner: OWNER.user2, createdAt: STAMP, updatedAt: STAMP,
    }]})
    await openShopAs(page, 'moderator')

    const card = page.getByRole('region', {name: 'Reports and suggestions', exact: true})
    const row = card.getByRole('listitem').filter({hasText: 'The website preview is inappropriate or wrong'})
    await row.getByRole('button', {name: 'Confirm'}).click()
    await expect(row.getByRole('radio', {name: 'Remove the screenshot: inappropriate content'})).toBeChecked()
    await row.getByText('Remove the screenshot: bad capture', {exact: true}).click()
    await row.getByRole('button', {name: 'Confirm report'}).click()

    await expect(preview(page)).toHaveCount(0)
    await expect(notice(page)).toContainText('Bad capture')
    expect(await liveStore(page)).toMatchObject({screenshotRemovedReason: 'bad_capture'})
  })
})
