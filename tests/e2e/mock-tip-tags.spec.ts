import {expect, test} from './fixtures/mock-mode'
import type {Page} from '@playwright/test'
import {mockRecords, seed, tipRecord, OWNER} from './helpers/contributeTips'
import {signInAsPersona} from './helpers/personas'

const at = '2026-03-01T10:00:00.000Z'
const category = (id: string, name: string, sortOrder: number) => ({id, name, slug: id, color: '#F57C00', sortOrder, createdAt: at, updatedAt: at})
const tag = (id: string, name: string, categoryId: string) => ({id, name, slug: id, categoryId, createdAt: at, updatedAt: at})

const CATEGORIES = [category('armor', 'Armor', 1), category('props', 'Props', 2), category('wigs', 'Wigs', 3)]
const TAGS = [
  tag('foam-a', 'Foam', 'armor'), tag('foam-p', 'Foam', 'props'),
  tag('finish-a', 'Finishing', 'armor'), tag('finish-p', 'Finishing', 'props'), tag('finish-w', 'Finishing', 'wigs'),
  tag('code', 'Code', 'props'), tag('styling', 'Styling', 'wigs'),
]
const TIPS = [
  tipRecord({id: 'tip-many', title: 'Many tags', content: 'x', owner: OWNER.user, tagIds: ['foam-a', 'foam-p', 'finish-a', 'code', 'styling', 'finish-w'], createdAt: at}),
  tipRecord({id: 'tip-foam', title: 'Armor foam only', content: 'x', owner: OWNER.user, tagIds: ['foam-a'], createdAt: at}),
]

const picker = (page: Page) => page.getByRole('group', {name: 'Tags', exact: true})
const option = (page: Page, name: string) => picker(page).getByRole('button', {name, exact: true})
const question = (page: Page, name: string) => page.getByRole('group', {name: `What is “${name}” for?`})
const scope = (page: Page, name: string, category: string) => question(page, name).getByRole('button', {name: category, exact: true})
const tagsOf = async (page: Page, id: string) => (await mockRecords(page, 'Tip')).find(tip => tip.id === id)?.tagIds

test.beforeEach(({page}) => seed(page, {Tip: TIPS, TipTag: TAGS, TipTagCategory: CATEGORIES}))

test.describe('what readers see', () => {
  test('a card shows three tags with their category and counts the rest; the tip page shows them all', async ({page}) => {
    await page.goto('/tips')
    const card = page.getByRole('link', {name: /Many tags/})
    await expect(card.getByRole('listitem')).toHaveText(['Foam', 'Armor: Finishing', 'Props: Code', /\+2/])

    await page.goto('/tips/tip-many')
    await expect(page.getByRole('list', {name: 'Tags'}).getByRole('listitem'))
      .toHaveText(['Foam', 'Armor: Finishing', 'Props: Code', 'Wigs: Styling', 'Wigs: Finishing'])
  })

  test('an active filter says which category it is', async ({page}) => {
    await page.goto('/tips')
    await page.getByRole('checkbox', {name: 'Code', exact: true}).check({force: true})
    await expect(page.getByRole('group', {name: 'Active filters'}).getByText('Props: Code')).toBeVisible()
  })
})

test.describe('picking tags for a tip', () => {
  test.beforeEach(async ({page}) => {
    await signInAsPersona(page, 'user')
    await page.goto('/tips/tip-foam/edit')
    await expect(option(page, 'Code')).toBeVisible()
  })

  test('a name gets the categories the tip already has, and they can be changed', async ({page}) => {
    await expect(scope(page, 'Foam', 'Armor')).toHaveAttribute('aria-pressed', 'true')
    await expect(scope(page, 'Foam', 'Props')).toHaveAttribute('aria-pressed', 'false')

    await option(page, 'Finishing').click()
    await expect(scope(page, 'Finishing', 'Armor')).toHaveAttribute('aria-pressed', 'true')
    await expect(scope(page, 'Finishing', 'Props')).toHaveAttribute('aria-pressed', 'false')

    // One category: picked at once, nothing to choose. It does not change the tags that were there.
    await option(page, 'Code').click()
    await expect(option(page, 'Code')).toHaveAttribute('aria-pressed', 'true')
    await expect(question(page, 'Code')).toHaveCount(0)
    await expect(scope(page, 'Finishing', 'Props')).toHaveAttribute('aria-pressed', 'false')

    // Every category that fits: the tip now has Armor and Props.
    await question(page, 'Finishing').getByRole('button', {name: 'Remove Finishing'}).click()
    await option(page, 'Finishing').click()
    for (const name of ['Armor', 'Props']) await expect(scope(page, 'Finishing', name)).toHaveAttribute('aria-pressed', 'true')
    await expect(scope(page, 'Finishing', 'Wigs')).toHaveAttribute('aria-pressed', 'false')
  })

  test('nothing known yet: the author chooses, publishing waits, and one answer fills the others', async ({page}) => {
    await question(page, 'Foam').getByRole('button', {name: 'Remove Foam'}).click()
    await option(page, 'Foam').click()
    await option(page, 'Finishing').click()
    for (const name of ['Foam', 'Finishing']) await expect(question(page, name).locator('[aria-pressed="true"]')).toHaveCount(0)

    await page.getByRole('button', {name: 'Publish changes'}).first().click()
    await page.getByRole('dialog').getByRole('button', {name: 'Publish changes'}).click()
    await expect(page.getByText(/Choose what .*Foam.* is for, or remove it\./).last()).toBeVisible()
    await expect(page).toHaveURL(/\/edit$/)

    await scope(page, 'Foam', 'Armor').click()
    await expect(scope(page, 'Finishing', 'Armor')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('alert').filter({hasText: 'Choose what'})).toHaveCount(0)
  })

  test('a new name asks for one category; an existing name cannot be added again', async ({page}) => {
    const search = page.getByRole('textbox', {name: 'Search or add'}).first()
    await search.fill('styling')
    await expect(page.getByText('Add “styling”')).toHaveCount(0)

    await search.fill('Worbla')
    await page.getByRole('button', {name: 'Add “Worbla”'}).click()
    await page.getByRole('group', {name: 'Which category does “Worbla” belong to?'}).getByRole('button', {name: 'Armor', exact: true}).click()

    await expect(option(page, 'Worbla')).toHaveAttribute('aria-pressed', 'true')
    expect((await mockRecords(page, 'TipTag')).find(row => row.name === 'Worbla')).toMatchObject({categoryId: 'armor'})
  })
})

test.describe('admin: merging and deleting', () => {
  const openMenu = async (page: Page, panel: string, name: string) => {
    const chip = page.locator('.v-card', {hasText: panel}).getByText(name, {exact: true})
    await chip.locator('xpath=ancestor::div[@draggable][1]').getByRole('button', {name: 'More options'}).click()
  }

  test.beforeEach(async ({page}) => {
    await signInAsPersona(page, 'admin')
    await page.goto('/admin/tips/tip-tags')
    await expect(page.getByText('Styling', {exact: true})).toBeVisible()
  })

  test('merging replaces the tag on every tip', async ({page}) => {
    await openMenu(page, 'Armor', 'Foam')
    await page.getByText('Merge into…').click()
    const dialog = page.getByRole('dialog', {name: 'Merge “Armor: Foam”'})
    await dialog.getByRole('combobox', {name: 'Merge into'}).fill('Props: Foam')
    await page.getByRole('option', {name: 'Props: Foam'}).click()
    await expect(dialog.getByText('“Props: Foam” replaces “Armor: Foam” on 2 tips.')).toBeVisible()
    await dialog.getByRole('button', {name: 'Merge and delete Foam'}).click()

    await expect(page.getByText('Tags merged')).toBeVisible()
    expect(await tagsOf(page, 'tip-foam')).toEqual(['foam-p'])
  })

  test('moving a tag onto an existing name offers the merge, and cancel changes nothing', async ({page}) => {
    await openMenu(page, 'Armor', 'Foam')
    await page.getByRole('listitem').filter({hasText: /^Props$/}).click()
    const dialog = page.getByRole('dialog', {name: 'Merge “Armor: Foam”'})
    await expect(dialog.getByText('“Props: Foam” replaces “Armor: Foam” on 2 tips.')).toBeVisible()
    await dialog.getByRole('button', {name: 'Cancel'}).click()

    await expect(dialog).toHaveCount(0)
    expect((await mockRecords(page, 'TipTag')).find(row => row.id === 'foam-a')).toMatchObject({categoryId: 'armor'})
  })

  test('deleting says what uses the tag and takes it off', async ({page}) => {
    await openMenu(page, 'Props', 'Code')
    await page.getByText('Delete', {exact: true}).click()
    const dialog = page.getByRole('dialog', {name: 'Delete “Code”'})
    await expect(dialog.getByText('This tag is used by 1 tip.')).toBeVisible()
    await dialog.getByRole('button', {name: 'Delete'}).click()

    await expect(page.getByText('Tag deleted')).toBeVisible()
    expect(await tagsOf(page, 'tip-many')).not.toContain('code')
  })

  test('a tag needs a category and cannot be called like it', async ({page}) => {
    await openMenu(page, 'Props', 'Code')
    await page.getByText('Edit tag').click()
    const dialog = page.getByRole('dialog', {name: 'Edit tag'})
    await dialog.getByRole('textbox').first().fill('props')
    await dialog.getByRole('button', {name: 'Save'}).click()
    await expect(dialog.getByText('A tag can\'t have the same name as its category')).toBeVisible()
    await expect(dialog.getByText('Tag Colour')).toHaveCount(0)
  })
})

test('a member has no access to the tag administration', async ({page}) => {
  await signInAsPersona(page, 'user')
  await page.goto('/admin/tips/tip-tags')
  await expect(page).toHaveURL(/\/403/)
})
