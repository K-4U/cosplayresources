import {expect, test} from './fixtures/mock-mode'
import {signInAsPersona} from './helpers/personas'
import {OWN_TIP, mockRecords, seedTips, signInRequiringMember, tipHeading} from './helpers/contributeTips'
import type {Page} from '@playwright/test'

// What each page offers in the actions dialog ("This page"), and the keys that go with it: the detail page's `E` and
// `F`, and the editor's Ctrl/Cmd+S and `P` (which asks before it publishes).
const dialog = (page: Page) => page.getByRole('dialog', {name: 'Actions'})
const searchField = (page: Page) => page.getByRole('combobox', {name: 'Search actions'})
const titleField = (page: Page) => page.getByRole('textbox', {name: 'What problem are you solving?'})
const thisPage = (page: Page) => dialog(page).getByRole('group', {name: 'This page'})

async function openActions(page: Page) {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(dialog(page)).toBeVisible()
  await expect(searchField(page)).toBeFocused()
}

/** Runs one action from the dialog by typing a part of its name. */
async function runFromDialog(page: Page, query: string) {
  await openActions(page)
  await page.keyboard.type(query)
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toBeHidden()
}

test.describe('a tip page offers what this visitor may do', () => {
  test.beforeEach(async ({page}) => {
    await seedTips(page)
  })

  test('the owner gets Edit, Favourite, Delete and Back, with the keys of the first two', async ({page}) => {
    await signInRequiringMember(page, 'user')
    await page.goto(`/tips/${OWN_TIP.id}`)
    await expect(tipHeading(page, OWN_TIP.title)).toBeVisible()
    await page.locator('body').click()
    await openActions(page)

    const group = thisPage(page)
    await expect(group.getByRole('option', {name: /Edit/})).toContainText('E')
    await expect(group.getByRole('option', {name: /Add to Favourites/})).toContainText('F')
    await expect(group.getByRole('option', {name: /Delete/})).toBeVisible()
    await expect(group.getByRole('option', {name: /Back to Tips/})).toBeVisible()
  })

  test('a guest only gets Report and Back: no Edit, Favourite or Delete', async ({page}) => {
    await signInAsPersona(page, 'guest')
    await page.goto(`/tips/${OWN_TIP.id}`)
    await expect(tipHeading(page, OWN_TIP.title)).toBeVisible()
    await page.locator('body').click()
    await openActions(page)

    const group = thisPage(page)
    await expect(group.getByRole('option')).toHaveCount(2)
    await expect(group.getByRole('option', {name: /Report this tip/})).toBeVisible()
    await expect(group.getByRole('option', {name: /Back to Tips/})).toBeVisible()
  })

  test('Favourite from the dialog flips the heart, and the action then offers to undo it', async ({page}) => {
    await signInRequiringMember(page, 'user')
    await page.goto(`/tips/${OWN_TIP.id}`)
    await expect(tipHeading(page, OWN_TIP.title)).toBeVisible()
    const heart = page.getByRole('button', {name: /Favourites$/})
    await expect(heart).toHaveAttribute('aria-pressed', 'false')
    await page.locator('body').click()

    await runFromDialog(page, 'add to fav')
    await expect(heart).toHaveAttribute('aria-pressed', 'true')

    await openActions(page)
    await expect(thisPage(page).getByRole('option', {name: /Remove from Favourites/})).toBeVisible()
    await expect(thisPage(page).getByRole('option', {name: /Add to Favourites/})).toHaveCount(0)
  })

  test('Delete from the dialog asks first, and Cancel leaves the tip alone', async ({page}) => {
    await signInRequiringMember(page, 'user')
    await page.goto(`/tips/${OWN_TIP.id}`)
    await expect(tipHeading(page, OWN_TIP.title)).toBeVisible()
    await page.locator('body').click()

    await runFromDialog(page, 'delete')
    const confirm = page.getByRole('dialog', {name: 'Are you sure you want to delete this tip?'})
    await expect(confirm).toBeVisible()
    await confirm.getByRole('button', {name: 'Cancel'}).click()
    await expect(confirm).toBeHidden()
    expect((await mockRecords(page, 'Tip')).some((row) => row.id === OWN_TIP.id)).toBe(true)
  })

  test('Back to Tips from the dialog goes to the list', async ({page}) => {
    await signInAsPersona(page, 'guest')
    await page.goto(`/tips/${OWN_TIP.id}`)
    await expect(tipHeading(page, OWN_TIP.title)).toBeVisible()
    await page.locator('body').click()

    await runFromDialog(page, 'back')
    await expect(page).toHaveURL('/tips')
  })

  test('the actions of a page are gone once you leave it', async ({page}) => {
    await signInRequiringMember(page, 'user')
    await page.goto(`/tips/${OWN_TIP.id}`)
    await expect(tipHeading(page, OWN_TIP.title)).toBeVisible()
    await page.getByRole('navigation', {name: 'Navigation'}).getByRole('link', {name: 'Home'}).click()
    await expect(page).toHaveURL('/')
    await page.locator('body').click()
    await openActions(page)

    await expect(dialog(page).getByRole('group', {name: 'This page'})).toHaveCount(0)
    await expect(dialog(page).getByRole('group', {name: 'Go to'})).toBeVisible()
  })
})

test.describe('the editor of a published tip', () => {
  test.beforeEach(async ({page}) => {
    await seedTips(page)
    await signInRequiringMember(page, 'user')
    await page.goto(`/tips/${OWN_TIP.id}/edit`)
    await expect(titleField(page)).toHaveValue(OWN_TIP.title)
  })

  test('offers Save, Publish (greyed out, with the reason), Unpublish and Back', async ({page}) => {
    await openActions(page)

    const group = thisPage(page)
    await expect(group.getByRole('option', {name: /Save draft/})).toContainText(/Ctrl|⌘/)
    const publish = group.getByRole('option', {name: /Publish changes/})
    await expect(publish).toHaveAttribute('aria-disabled', 'true')
    await expect(publish).toContainText('No changes to publish')
    await expect(group.getByRole('option', {name: /Unpublish/})).toBeVisible()
    await expect(group.getByRole('option', {name: /Back/})).toBeVisible()
    // Nothing is changed, so there is nothing to discard.
    await expect(group.getByRole('option', {name: /Discard changes/})).toHaveCount(0)
  })

  test('a greyed-out Publish does nothing when chosen, and the dialog stays open', async ({page}) => {
    await openActions(page)
    await page.keyboard.type('publish changes')
    await page.keyboard.press('Enter')

    await expect(dialog(page)).toBeVisible()
    await expect(page.getByRole('dialog', {name: /Publish your changes/})).toHaveCount(0)
  })

  test('Ctrl/Cmd+S in the title field saves the draft and stays on the page', async ({page}) => {
    await titleField(page).fill('Saved with the keyboard')
    await page.keyboard.press('ControlOrMeta+s')

    await expect(page.getByText(/Draft saved at/)).toBeVisible()
    await expect(page).toHaveURL(/\/edit$/)
    await expect(titleField(page)).toHaveValue('Saved with the keyboard')
    const drafts = (await mockRecords(page, 'Draft')).filter((row) => row.entityType === 'Tip')
    expect(drafts).toHaveLength(1)
    expect(JSON.parse(String(drafts[0]!.payload)).title).toBe('Saved with the keyboard')
  })

  test('Publish from the dialog asks first; Escape keeps everything as it was', async ({page}) => {
    await titleField(page).fill('Not yet published')
    await runFromDialog(page, 'publish')

    const confirm = page.getByRole('dialog', {name: /Publish your changes/})
    await expect(confirm).toBeVisible()
    await expect(confirm.getByRole('button', {name: 'Publish changes'})).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(confirm).toBeHidden()

    await expect(page).toHaveURL(/\/edit$/)
    expect((await mockRecords(page, 'Tip')).find((row) => row.id === OWN_TIP.id)?.title).toBe(OWN_TIP.title)
  })

  test('the Publish button asks the same question and cancelling keeps the live tip unchanged', async ({page}) => {
    await titleField(page).fill('Not yet published')
    await page.getByRole('button', {name: 'Publish changes'}).click()
    const confirm = page.getByRole('dialog', {name: /Publish your changes/})
    await expect(confirm.getByRole('button', {name: 'Publish changes'})).toBeFocused()
    await confirm.getByRole('button', {name: 'Cancel'}).click()
    await expect(page).toHaveURL(/\/edit$/)
    expect((await mockRecords(page, 'Tip')).find((row) => row.id === OWN_TIP.id)?.title).toBe(OWN_TIP.title)
  })

  test('Publish from the dialog validates the form after confirmation', async ({page}) => {
    await titleField(page).fill('')
    await runFromDialog(page, 'publish')
    const confirm = page.getByRole('dialog', {name: /Publish your changes/})
    await confirm.getByRole('button', {name: 'Publish changes'}).click()
    await expect(page.getByText('Give your tip a title of at least 3 characters.')).toBeVisible()
    await expect(page).toHaveURL(/\/edit$/)
    expect((await mockRecords(page, 'Tip')).find((row) => row.id === OWN_TIP.id)?.title).toBe(OWN_TIP.title)
  })

  test('Publish from the dialog, then Enter on the question, publishes the tip', async ({page}) => {
    await titleField(page).fill('Published with the keyboard')
    await runFromDialog(page, 'publish')

    const confirm = page.getByRole('dialog', {name: /Publish your changes/})
    await expect(confirm.getByRole('button', {name: 'Publish changes'})).toBeFocused()
    await page.keyboard.press('Enter')

    await expect(tipHeading(page, 'Published with the keyboard')).toBeVisible()
    expect((await mockRecords(page, 'Tip')).find((row) => row.id === OWN_TIP.id)).toMatchObject({title: 'Published with the keyboard', published: true})
  })

  test('`P` publishes only when you are not typing: in a field it is the letter p', async ({page}) => {
    await titleField(page).fill('Changed')
    await titleField(page).click()
    await page.keyboard.press('End')
    await page.keyboard.type('p')
    await expect(titleField(page)).toHaveValue('Changedp')
    await expect(page.getByRole('dialog')).toHaveCount(0)

    // Out of the field, the same key asks to publish.
    await page.locator('body').click({position: {x: 5, y: 5}})
    await page.keyboard.press('p')
    await expect(page.getByRole('dialog', {name: /Publish your changes/})).toBeVisible()
  })

  test('with a question open, other keys do not trigger anything behind it', async ({page}) => {
    await titleField(page).fill('Question open')
    await runFromDialog(page, 'publish')
    await expect(page.getByRole('dialog', {name: /Publish your changes/})).toBeVisible()

    await page.keyboard.press('ControlOrMeta+k')
    await expect(dialog(page)).toHaveCount(0)
    await page.keyboard.press('Escape')
  })

  test('Discard changes appears once there is something to discard, and asks first', async ({page}) => {
    await titleField(page).fill('Thrown away')
    await expect(page.getByText(/Draft changes saved at/)).toBeVisible({timeout: 10_000})
    await runFromDialog(page, 'discard')

    const confirm = page.getByRole('dialog', {name: /Discard/})
    await expect(confirm).toBeVisible()
    await confirm.getByRole('button', {name: 'Discard changes'}).click()
    await expect(titleField(page)).toHaveValue(OWN_TIP.title)
  })

  test('Unpublish from the dialog asks first, then takes the tip offline', async ({page}) => {
    await runFromDialog(page, 'unpublish')

    const confirm = page.getByRole('dialog', {name: /Unpublish/})
    await expect(confirm).toBeVisible()
    await confirm.getByRole('button', {name: 'Unpublish'}).click()
    await expect(page.getByText(/No longer published/)).toBeVisible()
    expect((await mockRecords(page, 'Tip')).find((row) => row.id === OWN_TIP.id)).toMatchObject({published: false})
  })

  test('Back from the dialog leaves like the Back button', async ({page}) => {
    await runFromDialog(page, 'back')
    await expect(page).not.toHaveURL(/\/edit$/)
  })
})

test.describe('the editor of a new tip', () => {
  test('offers no editor actions while the wizard has the page', async ({page}) => {
    await seedTips(page)
    await signInRequiringMember(page, 'user')
    await page.goto('/tips/add')
    await page.locator('body').click()
    await openActions(page)

    await expect(dialog(page).getByRole('option', {name: /Save draft/})).toHaveCount(0)
    await expect(dialog(page).getByRole('option', {name: /Publish/})).toHaveCount(0)
  })
})

test.describe('a list page', () => {
  const listSearch = (page: Page) => page.getByRole('textbox', {name: 'Search tips'})

  test.beforeEach(async ({page}) => {
    await seedTips(page)
    await signInRequiringMember(page, 'user')
    await page.goto('/tips')
    await expect(page.getByRole('region', {name: 'Tip results'})).toBeVisible()
    await page.locator('body').click({position: {x: 5, y: 5}})
  })

  test('`/` focuses the search without typing a slash into it', async ({page}) => {
    await page.keyboard.press('/')

    await expect(listSearch(page)).toBeFocused()
    await expect(listSearch(page)).toHaveValue('')
    await page.keyboard.type('sand')
    await expect(listSearch(page)).toHaveValue('sand')
  })

  test('`/` is just a slash while typing in the search field', async ({page}) => {
    await listSearch(page).click()
    await page.keyboard.type('a/b')
    await expect(listSearch(page)).toHaveValue('a/b')
  })

  test('below the width where the filters sit beside the list, `/` opens them first', async ({page}) => {
    await page.setViewportSize({width: 900, height: 900})
    await expect(listSearch(page)).toBeHidden()
    await page.locator('body').click({position: {x: 5, y: 5}})
    await page.keyboard.press('/')

    await expect(listSearch(page)).toBeVisible()
    await expect(listSearch(page)).toBeFocused()
  })

  test('the dialog offers Search, the other view, and Add; "Clear all filters" only once one is set', async ({page}) => {
    await openActions(page)
    const group = thisPage(page)
    await expect(group.getByRole('option', {name: /Search this list/})).toContainText('/')
    await expect(group.getByRole('option', {name: /Show as list/})).toBeVisible()
    await expect(group.getByRole('option', {name: /Add Tip/})).toBeVisible()
    await expect(group.getByRole('option', {name: /Clear all filters/})).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toBeHidden()

    await page.keyboard.press('/')
    await page.keyboard.type('sand')
    await page.locator('body').click({position: {x: 5, y: 5}})
    await openActions(page)
    await expect(thisPage(page).getByRole('option', {name: /Clear all filters/})).toBeVisible()
  })

  test('Show as list switches the view, and then offers to go back to the grid', async ({page}) => {
    await runFromDialog(page, 'as list')
    await openActions(page)
    await expect(thisPage(page).getByRole('option', {name: /Show as grid/})).toBeVisible()
    await expect(thisPage(page).getByRole('option', {name: /Show as list/})).toHaveCount(0)
  })

  test('Add Tip from the dialog opens the add page', async ({page}) => {
    await runFromDialog(page, 'add tip')
    await expect(page).toHaveURL('/tips/add')
  })

  test('a guest gets no Add Tip', async ({page}) => {
    await signInAsPersona(page, 'guest')
    await page.goto('/tips')
    await expect(page.getByRole('region', {name: 'Tip results'})).toBeVisible()
    await page.locator('body').click({position: {x: 5, y: 5}})
    await openActions(page)

    await expect(thisPage(page).getByRole('option', {name: /Search this list/})).toBeVisible()
    await expect(thisPage(page).getByRole('option', {name: /Add Tip/})).toHaveCount(0)
  })
})
