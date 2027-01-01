import {expect, test} from './fixtures/mock-mode'
import type {Page} from '@playwright/test'
import {mockRecords, seed} from './helpers/contributeTips'
import {signInAsPersona} from './helpers/personas'

const at = '2026-03-01T10:00:00.000Z'
const TEXTILE = 'rgb(67, 160, 71)'
const category = (id: string, name: string, color: string, sortOrder: number) => ({id, name, slug: id, color, sortOrder, createdAt: at, updatedAt: at})
const material = (id: string, name: string, categoryId?: string) => ({id, name, slug: id, categoryId, createdAt: at, updatedAt: at})

const CATEGORIES = [category('textile', 'Textile', '#43A047', 1), category('paint', 'Paint', '#D81B60', 2)]
const MATERIALS = [
  material('fabric', 'Fabric', 'textile'), material('zippers', 'Zippers', 'textile'), material('buttons', 'Buttons', 'textile'),
  material('primer', 'Primer', 'paint'), material('varnish', 'Varnish', 'paint'), material('airbrush', 'Airbrush', 'paint'),
  material('feathers', 'Feathers'),
]
const STORE = {
  id: 'store-many', name: 'Everything Shop', slug: 'everything-shop', url: 'https://example.com/everything', description: 'x', owner: 'mock-user-admin',
  tagIds: ['fabric', 'feathers', 'primer', 'zippers', 'varnish', 'buttons', 'airbrush'], published: true, createdAt: at, updatedAt: at,
}

const chip = (page: Page, name: string) => page.getByRole('listitem').filter({hasText: new RegExp(`^${name}$`)}).locator('.v-chip')

test.beforeEach(({page}) => seed(page, {Store: [STORE], StoreTag: MATERIALS, StoreTagCategory: CATEGORIES}))

test.describe('what visitors see', () => {
  test('a card shows five materials by name and counts the rest; the store page shows them all', async ({page}) => {
    await page.goto('/stores')
    const card = page.getByRole('link', {name: /Everything Shop/})
    await expect(card.getByRole('list', {name: 'Materials sold'}).getByRole('listitem')).toHaveText(['Fabric', 'Feathers', 'Primer', 'Zippers', 'Varnish', /\+2/])

    await page.goto('/stores/everything-shop')
    for (const {name} of MATERIALS) await expect(chip(page, name)).toBeVisible()
  })

  test('a chip has the color of its category; without a category it stays neutral', async ({page}) => {
    for (const path of ['/stores', '/stores/everything-shop']) {
      await page.goto(path)
      await expect(chip(page, 'Fabric')).toHaveCSS('background-color', TEXTILE)
      await expect(chip(page, 'Zippers')).toHaveCSS('background-color', TEXTILE)
      await expect(chip(page, 'Primer')).toHaveCSS('background-color', 'rgb(216, 27, 96)')
      await expect(chip(page, 'Feathers')).not.toHaveAttribute('style', /background-color/)
    }
  })

  test('the filter checkboxes have the color of the category, "select all" too', async ({page}) => {
    await page.goto('/stores')
    for (const name of ['Fabric', 'Select all in Textile']) {
      await expect(page.getByRole('checkbox', {name, exact: true})).toHaveCSS('border-top-color', TEXTILE)
    }
  })
})

test.describe('admin: store tags', () => {
  const panel = (page: Page, name: string) => page.locator('.v-card', {hasText: name})

  const openMenu = async (page: Page, category: string, name: string) => {
    const tag = panel(page, category).getByText(name, {exact: true})
    await tag.locator('xpath=ancestor::div[@draggable][1]').getByRole('button', {name: 'More options'}).click()
  }

  test.beforeEach(async ({page}) => {
    await signInAsPersona(page, 'admin')
    await page.goto('/admin/stores/tags')
    await expect(page.getByText('Fabric', {exact: true})).toBeVisible()
  })

  test('the color is set on the category', async ({page}) => {
    await panel(page, 'Textile').getByRole('button', {name: 'More options'}).first().click()
    await page.getByText('Edit category').click()
    const dialog = page.getByRole('dialog', {name: 'Edit category'})
    await dialog.getByRole('button', {name: 'Category colour'}).click()
    const hex = page.locator('.v-color-picker input[type="text"]')
    await hex.fill('#112233')
    await hex.press('Enter')
    await page.keyboard.press('Escape')
    await dialog.getByRole('button', {name: 'Save'}).click()

    await expect(page.getByText('Category saved')).toBeVisible()
    expect(String((await mockRecords(page, 'StoreTagCategory')).find(row => row.id === 'textile')?.color).toLowerCase()).toBe('#112233')
  })

  test('a name exists once over all categories, and a category is optional', async ({page}) => {
    await panel(page, 'Textile').getByRole('button', {name: 'Add', exact: true}).click()
    const dialog = page.getByRole('dialog', {name: 'Add'})
    await dialog.getByRole('textbox').first().fill('primer')
    await dialog.getByRole('button', {name: 'Save'}).click()
    await expect(dialog.getByText('There is already a tag called “Primer”')).toBeVisible()
    await dialog.getByRole('button', {name: 'Cancel'}).click()
    await expect(dialog).toHaveCount(0)

    await openMenu(page, 'Textile', 'Zippers')
    await page.getByRole('listitem').filter({hasText: /^Uncategorized$/}).click()
    await expect(page.getByText('Tag moved')).toBeVisible()
    expect((await mockRecords(page, 'StoreTag')).find(row => row.id === 'zippers')?.categoryId ?? null).toBeNull()
  })

  test('renaming onto a name of another category offers the merge', async ({page}) => {
    await openMenu(page, 'Textile', 'Buttons')
    await page.getByText('Edit tag').click()
    const dialog = page.getByRole('dialog', {name: 'Edit tag'})
    await dialog.getByRole('textbox').first().fill('Varnish')
    await dialog.getByRole('button', {name: 'Save'}).click()
    await expect(page.getByRole('dialog', {name: 'Merge “Textile: Buttons”'}).getByText('“Paint: Varnish” replaces “Textile: Buttons” on 1 store.')).toBeVisible()
  })
})
