import {expect, test} from './fixtures/mock-mode'
import {signInAsPersona} from './helpers/personas'

// The actions dialog: opened with Ctrl/Cmd+K, `.` or `?` (or the app-bar button), a searchable list of what can be done.
const dialog = (page: import('@playwright/test').Page) => page.getByRole('dialog', {name: 'Actions'})
const searchField = (page: import('@playwright/test').Page) => page.getByRole('combobox', {name: 'Search actions'})
// Once a query is long enough to search, ONE extra option hands the words over to the site search; these tests count the actions only.
const actionOptions = (page: import('@playwright/test').Page) => page.getByRole('option').filter({hasNotText: 'Search everywhere for'})

// A bare key is text while a field has focus, and right after a persona switch the login field still does: wait until
// the page itself has the focus before pressing one.
async function pageHasFocus(page: import('@playwright/test').Page) {
  await expect(page.locator('body')).toBeFocused()
}

async function openWithKey(page: import('@playwright/test').Page, key: string) {
  await page.keyboard.press(key)
  await expect(dialog(page)).toBeVisible()
  await expect(searchField(page)).toBeFocused()
}

test.describe('actions dialog: opening and closing', () => {
  test('Ctrl/Cmd+K opens it with the search field focused, and the same key (or Escape) closes it', async ({page}) => {
    await signInAsPersona(page, 'user')
    await openWithKey(page, 'ControlOrMeta+k')

    await page.keyboard.press('ControlOrMeta+k')
    await expect(dialog(page)).toBeHidden()

    await openWithKey(page, 'ControlOrMeta+k')
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toBeHidden()
  })

  test('the app-bar button opens it and shows the key', async ({page}) => {
    await page.setViewportSize({width: 1600, height: 900})
    await signInAsPersona(page, 'user')
    const button = page.getByRole('button', {name: 'Search actions'})
    await expect(button).toContainText(/Ctrl|⌘/)

    await button.click()
    await expect(dialog(page)).toBeVisible()
    await expect(searchField(page)).toBeFocused()
  })

  test('the app-bar button shrinks to the magnifier below 1545px and still opens it', async ({page}) => {
    await page.setViewportSize({width: 1300, height: 900})
    await signInAsPersona(page, 'user')
    await expect(page.getByRole('link', {name: 'Tips & Tricks'})).toBeVisible()
    const button = page.getByRole('button', {name: 'Search actions'})
    await expect(button).toBeVisible()
    await expect(button.locator('kbd').first()).toBeHidden()

    await button.click()
    await expect(dialog(page)).toBeVisible()
  })

  test('there is no app-bar button below the desktop breakpoint', async ({page}) => {
    await page.setViewportSize({width: 800, height: 900})
    await signInAsPersona(page, 'user')
    await expect(page.getByRole('button', {name: 'Open navigation menu'})).toBeVisible()
    await expect(page.getByRole('button', {name: 'Search actions'})).toHaveCount(0)
  })

  test('a bare `.` opens it from the page, but is just a dot in a text field', async ({page}) => {
    await page.goto('/login')
    const username = page.getByRole('textbox', {name: 'Username or email'})
    await username.click()
    await page.keyboard.type('a.b')
    await expect(username).toHaveValue('a.b')
    await expect(dialog(page)).toBeHidden()

    // Ctrl/Cmd+K is not text, so it works from inside the field.
    await openWithKey(page, 'ControlOrMeta+k')
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toBeHidden()

    await signInAsPersona(page, 'user')
    await pageHasFocus(page)
    await openWithKey(page, '.')
  })
})

test.describe('actions dialog: using the list', () => {
  test('typing narrows the list; Enter runs the first match and closes the dialog', async ({page}) => {
    await signInAsPersona(page, 'user')
    await openWithKey(page, 'ControlOrMeta+k')

    // "My stores" and "My favourite stores" match too, but the plain "Stores" is the closest and comes first.
    await page.keyboard.type('stores')
    await expect(actionOptions(page)).toHaveCount(3)
    await expect(actionOptions(page).first()).toHaveAccessibleName(/^Stores/)
    await page.keyboard.press('Enter')

    await expect(page).toHaveURL('/stores')
    await expect(dialog(page)).toBeHidden()
  })

  test('the arrow keys move through the options, and clicking one runs it', async ({page}) => {
    await signInAsPersona(page, 'user')
    await openWithKey(page, 'ControlOrMeta+k')

    const first = page.getByRole('option').first()
    await expect(first).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.press('ArrowDown')
    await expect(first).toHaveAttribute('aria-selected', 'false')
    await expect(page.getByRole('option').nth(1)).toHaveAttribute('aria-selected', 'true')
    await expect(searchField(page)).toHaveAttribute('aria-activedescendant', /actions-option-/)

    await page.getByRole('option', {name: /Tips/}).click()
    await expect(page).toHaveURL('/tips')
    await expect(dialog(page)).toBeHidden()
  })

  test('searching by a hidden keyword finds the action, and a word nobody has offers the site search instead', async ({page}) => {
    await signInAsPersona(page, 'user')
    await openWithKey(page, 'ControlOrMeta+k')

    await page.keyboard.type('log out')
    await expect(actionOptions(page)).toHaveCount(1)
    await expect(page.getByRole('option', {name: /Sign Out/})).toBeVisible()

    // Long enough to search the site: the hand-off row is the answer, so no "No action matches" line next to it.
    await searchField(page).fill('zzzzz')
    await expect(actionOptions(page)).toHaveCount(0)
    await expect(page.getByRole('option', {name: /Search everywhere for/})).toBeVisible()
    await expect(page.getByText('No action matches')).toHaveCount(0)

    // Too short to search the site: nothing to offer, so the dialog says so.
    await searchField(page).fill('z')
    await expect(dialog(page).getByRole('status')).toContainText('No action matches "z"')
  })

  test('toggle dark mode changes the theme', async ({page}) => {
    await signInAsPersona(page, 'user')
    const theme = page.getByRole('switch', {name: 'Dark Mode'})
    const before = await theme.getAttribute('aria-checked')
    await openWithKey(page, 'ControlOrMeta+k')

    await page.keyboard.type('dark')
    await page.keyboard.press('Enter')
    await expect(dialog(page)).toBeHidden()
    await expect(theme).toHaveAttribute('aria-checked', before === 'true' ? 'false' : 'true')
  })
})

test.describe('actions dialog: who sees what', () => {
  test('a guest is offered where to go, but not drafts, admin or sign out', async ({page}) => {
    await signInAsPersona(page, 'guest')
    await page.goto('/')
    await openWithKey(page, 'ControlOrMeta+k')

    await expect(page.getByRole('option', {name: /Tips/})).toBeVisible()
    await expect(page.getByRole('option', {name: /Stores/})).toBeVisible()
    for (const hidden of [/My drafts/, /Admin/, /Sign Out/]) await expect(page.getByRole('option', {name: hidden})).toHaveCount(0)
  })

  test('a member also gets My drafts and Sign Out, but not Admin', async ({page}) => {
    await signInAsPersona(page, 'user')
    await openWithKey(page, 'ControlOrMeta+k')

    await expect(page.getByRole('option', {name: /My drafts/})).toBeVisible()
    await expect(page.getByRole('option', {name: /Sign Out/})).toBeVisible()
    await expect(page.getByRole('option', {name: /Admin/})).toHaveCount(0)
  })

  test('an admin also gets Admin', async ({page}) => {
    await signInAsPersona(page, 'admin')
    await openWithKey(page, 'ControlOrMeta+k')

    await page.getByRole('option', {name: /Admin/}).click()
    await expect(page).toHaveURL('/admin')
  })
})

test.describe('keyboard shortcuts view', () => {
  test('`?` opens the cheat sheet, built from the same list, and Back returns to the actions', async ({page}) => {
    await signInAsPersona(page, 'user')
    await pageHasFocus(page)
    await page.keyboard.press('?')

    await expect(dialog(page)).toBeVisible()
    await expect(page.getByRole('heading', {name: 'Keyboard shortcuts'})).toBeVisible()
    // Every key of the list: both ways to open the dialog, and this view itself.
    const rows = page.getByRole('term')
    await expect(rows.filter({hasText: 'Search actions'})).toHaveCount(1)
    await expect(rows.filter({hasText: 'Keyboard shortcuts'})).toHaveCount(1)
    await expect(page.getByRole('definition').filter({hasText: /K\s*or\s*\./})).toHaveCount(1)

    await page.getByRole('button', {name: 'Back to actions'}).click()
    await expect(searchField(page)).toBeVisible()
  })

  test('choosing "Keyboard shortcuts" in the list switches the open dialog to the cheat sheet', async ({page}) => {
    await signInAsPersona(page, 'user')
    await openWithKey(page, 'ControlOrMeta+k')

    await page.keyboard.type('shortcuts')
    await page.keyboard.press('Enter')
    await expect(dialog(page)).toBeVisible()
    await expect(page.getByRole('heading', {name: 'Keyboard shortcuts'})).toBeVisible()
  })

  test('`?` is just a question mark in a text field', async ({page}) => {
    await page.goto('/login')
    const username = page.getByRole('textbox', {name: 'Username or email'})
    await username.click()
    await page.keyboard.type('why?')

    await expect(username).toHaveValue('why?')
    await expect(dialog(page)).toBeHidden()
  })
})
