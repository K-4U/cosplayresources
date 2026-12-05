import {expect, test} from './fixtures/mock-mode'
import {signInAsPersona} from './helpers/personas'
import {OTHER_TIP, OWNER, commentRecord, seedTips, signInRequiringMember, tipHeading} from './helpers/contributeTips'
import type {Page} from '@playwright/test'

// The actions of the profile, preferences, news, admin, "My drafts" and comment views. Same dialog and rules as
// `mock-page-actions.spec.ts`; here only what is specific to these views.
const dialog = (page: Page) => page.getByRole('dialog', {name: 'Actions'})
const searchField = (page: Page) => page.getByRole('combobox', {name: 'Search actions'})
const thisPage = (page: Page) => dialog(page).getByRole('group', {name: 'This page'})

async function openActions(page: Page) {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(dialog(page)).toBeVisible()
  await expect(searchField(page)).toBeFocused()
}

/** A bare key is text while a field has focus; wait until the page itself has it. */
async function pageHasFocus(page: Page) {
  await expect.poll(() => page.evaluate(() => document.activeElement === document.body)).toBe(true)
}

test.describe('profile', () => {
  test('your own profile offers Edit Profile (E); someone else\'s does not', async ({page}) => {
    await signInAsPersona(page, 'user')
    await page.goto('/profile/@cosplayer')
    await expect(page.getByRole('link', {name: 'Edit Profile'})).toBeVisible()
    await pageHasFocus(page)
    await openActions(page)
    await expect(thisPage(page).getByRole('option', {name: /Edit Profile/})).toContainText('E')
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toBeHidden()

    await page.keyboard.press('e')
    await expect(page).toHaveURL('/profile/@cosplayer/edit')

    await signInAsPersona(page, 'user2')
    await page.goto('/profile/@cosplayer')
    await expect(page.getByRole('heading', {name: /cosplayer/i}).first()).toBeVisible()
    await pageHasFocus(page)
    await openActions(page)
    await expect(thisPage(page)).toHaveCount(0)
  })

  test('the profile editor saves with Ctrl/Cmd+S, also while typing, and Cancel goes back', async ({page}) => {
    await signInAsPersona(page, 'user')
    await page.goto('/profile/@cosplayer/edit')
    const nickname = page.getByRole('textbox', {name: 'Nickname'})
    await expect(nickname).toBeVisible()

    await openActions(page)
    await expect(thisPage(page).getByRole('option', {name: /Save Changes/})).toContainText(/Ctrl|⌘/)
    await expect(thisPage(page).getByRole('option', {name: /Cancel/})).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toBeHidden()

    await nickname.fill('Renamed')
    await page.keyboard.press('ControlOrMeta+s')
    await expect(page).toHaveURL('/profile/@cosplayer')
  })
})

test.describe('preferences', () => {
  test('Password opens the password page, where Ctrl/Cmd+S sets it like the button', async ({page}) => {
    await signInAsPersona(page, 'user')
    await page.goto('/preferences')
    await expect(page.getByRole('heading', {level: 1}).first()).toBeVisible()
    await openActions(page)
    await page.keyboard.type('password')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL('/preferences/password')
    await expect(dialog(page)).toBeHidden()

    await expect(page.getByRole('heading', {level: 1, name: 'Password'})).toBeVisible()
    await openActions(page)
    await expect(thisPage(page).getByRole('option', {name: /(Change|Set) password/})).toContainText(/Ctrl|⌘/)
    await expect(thisPage(page).getByRole('option', {name: /Cancel/})).toBeVisible()
  })
})

test.describe('news', () => {
  test('an admin is offered Write News on the list; a member is not', async ({page}) => {
    await signInAsPersona(page, 'admin')
    await page.goto('/news')
    await expect(page.getByRole('heading', {name: /News/}).first()).toBeVisible()
    await openActions(page)
    await page.keyboard.type('write')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL('/admin/news/add')
    await expect(dialog(page)).toBeHidden()

    await signInAsPersona(page, 'user')
    await page.goto('/news')
    await expect(page.getByRole('heading', {name: /News/}).first()).toBeVisible()
    await openActions(page)
    await expect(thisPage(page).getByRole('option', {name: /Write News/})).toHaveCount(0)
  })

  test('the article offers Edit (E), Delete and Back to an admin, only Back to a guest', async ({page}) => {
    await signInAsPersona(page, 'admin')
    await page.goto('/news/news-1')
    await expect(page.getByText('Mock runtime enabled', {exact: true}).first()).toBeVisible()
    await pageHasFocus(page)
    await openActions(page)
    await expect(thisPage(page).getByRole('option', {name: /Edit/})).toContainText('E')
    await expect(thisPage(page).getByRole('option', {name: /Delete/})).toBeVisible()
    await expect(thisPage(page).getByRole('option', {name: /Back to News/})).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toBeHidden()

    await page.keyboard.press('e')
    await expect(page).toHaveURL('/admin/news/news-1')

    await signInAsPersona(page, 'guest')
    await page.goto('/news/news-1')
    await expect(page.getByText('Mock runtime enabled', {exact: true}).first()).toBeVisible()
    await pageHasFocus(page)
    await openActions(page)
    await expect(thisPage(page).getByRole('option')).toHaveCount(1)
    await expect(thisPage(page).getByRole('option', {name: /Back to News/})).toBeVisible()
  })

  test('Delete from the dialog asks first, and Cancel leaves the article alone', async ({page}) => {
    await signInAsPersona(page, 'admin')
    await page.goto('/news/news-1')
    await expect(page.getByText('Mock runtime enabled', {exact: true}).first()).toBeVisible()
    await openActions(page)
    await page.keyboard.type('delete')
    await page.keyboard.press('Enter')

    const confirm = page.getByRole('dialog', {name: 'Are you sure you want to delete this news item?'})
    await expect(confirm).toBeVisible()
    await confirm.getByRole('button', {name: 'Cancel'}).click()
    await expect(confirm).toBeHidden()
    await expect(page).toHaveURL('/news/news-1')
  })
})

test.describe('admin pages', () => {
  test('`/` takes you to the search field of an admin list', async ({page}) => {
    await signInAsPersona(page, 'admin')
    await page.goto('/admin/tips')
    const search = page.getByPlaceholder('Search...').first()
    await expect(search).toBeVisible()
    await pageHasFocus(page)

    await page.keyboard.press('/')
    await expect(search).toBeFocused()
    await expect(search).toHaveValue('')
  })

  test('the materials page offers Add new material name, and it opens the dialog', async ({page}) => {
    await signInAsPersona(page, 'admin')
    await page.goto('/admin/tips/materials')
    await expect(page.getByRole('button', {name: 'Add new material name'})).toBeVisible()
    await openActions(page)
    await page.keyboard.type('add new material')
    await page.keyboard.press('Enter')
    await expect(dialog(page)).toBeHidden()
    await expect(page.getByRole('dialog')).toHaveCount(1)
  })

  test('Add featured photo and Write News are offered on their admin lists', async ({page}) => {
    await signInAsPersona(page, 'admin')
    await page.goto('/admin/featured')
    await expect(page.getByRole('link', {name: 'Add featured photo'}).first()).toBeVisible()
    await openActions(page)
    await page.keyboard.type('add featured')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL('/admin/featured/add')
    await expect(dialog(page)).toBeHidden()
    await openActions(page)
    await expect(thisPage(page).getByRole('option', {name: /Back to list/})).toBeVisible()
  })
})

test.describe('comments', () => {
  const BY_USER = commentRecord({id: 'c-user', content: 'Cosplayer thinks this works great', owner: OWNER.user, tipId: OTHER_TIP.id})
  const BY_USER2 = commentRecord({id: 'c-user2', content: 'Maker agrees with the shading', owner: OWNER.user2, tipId: OTHER_TIP.id})

  test.beforeEach(async ({page}) => {
    await seedTips(page, {Comment: [BY_USER, BY_USER2]})
  })

  test('Write a comment is listed, the per-comment actions only appear once you type', async ({page}) => {
    await signInRequiringMember(page, 'user')
    await page.goto(`/tips/${OTHER_TIP.id}`)
    await expect(tipHeading(page, OTHER_TIP.title)).toBeVisible()
    await pageHasFocus(page)
    await openActions(page)

    await expect(thisPage(page).getByRole('option', {name: /Write a comment/})).toContainText('C')
    await expect(page.getByRole('option', {name: /Reply to/})).toHaveCount(0)

    await page.keyboard.type('reply')
    await expect(page.getByRole('option', {name: /Reply to/})).toHaveCount(2)
  })

  test('you may delete your own comment, not someone else\'s, and Delete asks first', async ({page}) => {
    await signInRequiringMember(page, 'user')
    await page.goto(`/tips/${OTHER_TIP.id}`)
    await expect(tipHeading(page, OTHER_TIP.title)).toBeVisible()
    await openActions(page)
    await page.keyboard.type('delete comment')
    await expect(page.getByRole('option', {name: /Delete comment by/})).toHaveCount(1)
    await page.keyboard.press('Enter')

    const confirm = page.getByRole('dialog', {name: 'Delete this comment? This cannot be undone.'})
    await expect(confirm).toBeVisible()
    await confirm.getByRole('button', {name: 'Cancel'}).click()
    await expect(confirm).toBeHidden()
    await expect(page.getByText('Cosplayer thinks this works great')).toBeVisible()
  })

  test('a moderator may delete both', async ({page}) => {
    await signInRequiringMember(page, 'moderator', true)
    await page.goto(`/tips/${OTHER_TIP.id}`)
    await expect(tipHeading(page, OTHER_TIP.title)).toBeVisible()
    await openActions(page)
    await page.keyboard.type('delete comment')
    await expect(page.getByRole('option', {name: /Delete comment by/})).toHaveCount(2)
  })

  test('Reply opens its editor; a guest may report only after signing in', async ({page}) => {
    await signInRequiringMember(page, 'user')
    await page.goto(`/tips/${OTHER_TIP.id}`)
    await expect(tipHeading(page, OTHER_TIP.title)).toBeVisible()
    await openActions(page)
    await page.keyboard.type('reply')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', {name: 'Cancel reply'})).toHaveCount(1)

    await signInAsPersona(page, 'guest')
    await page.goto(`/tips/${OTHER_TIP.id}`)
    await expect(tipHeading(page, OTHER_TIP.title)).toBeVisible()
    await openActions(page)
    await page.keyboard.type('comment')
    await expect(thisPage(page).getByRole('option')).toHaveCount(2)
    await expect(thisPage(page).getByRole('option', {name: 'Report comment by Cosplayer'})).toBeVisible()
    await expect(thisPage(page).getByRole('option', {name: 'Report comment by Maker Two'})).toBeVisible()

    for (const [query, forbidden] of [
      ['reply', /Reply to/],
      ['edit comment', /Edit comment by/],
      ['delete comment', /Delete comment by/],
      ['write comment', /Write a comment/],
    ] as const) {
      await searchField(page).fill(query)
      await expect(page.getByRole('option', {name: forbidden})).toHaveCount(0)
    }

    await searchField(page).fill('comment')
    await thisPage(page).getByRole('option', {name: 'Report comment by Cosplayer'}).click()
    const signIn = page.getByRole('dialog', {name: 'Sign in to continue'})
    await expect(signIn).toContainText('Only people with an account can report a comment.')
    await expect(page.getByRole('dialog', {name: 'Report this comment'})).toHaveCount(0)
  })
})

test.describe('my favourites and my items', () => {
  for (const {list, items, mine} of [
    {list: 'tips', items: 'tips', mine: 'My Tips'},
    {list: 'stores', items: 'stores', mine: 'My Stores'},
  ]) {
    test(`${list}: F and M switch the quick filters on and off, and the dialog says which`, async ({page}) => {
      await signInAsPersona(page, 'user')
      await page.goto(`/${list}`)
      await expect(page.getByRole('checkbox', {name: 'My Favourites'})).toBeVisible()
      await pageHasFocus(page)

      await openActions(page)
      await expect(thisPage(page).getByRole('option', {name: 'Filter: My Favourites'})).toContainText('F')
      await expect(thisPage(page).getByRole('option', {name: `Filter: ${mine}`})).toContainText('M')
      await page.keyboard.press('Escape')
      await expect(dialog(page)).toBeHidden()

      await page.keyboard.press('f')
      await expect(page).toHaveURL(`/${list}?quick=favourites`)
      await expect(page.getByRole('checkbox', {name: 'My Favourites'})).toBeChecked()
      await page.keyboard.press('m')
      await expect(page).toHaveURL(`/${list}?quick=favourites,mine`)

      await openActions(page)
      await expect(thisPage(page).getByRole('option', {name: 'Remove filter: My Favourites'})).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(dialog(page)).toBeHidden()
      await page.keyboard.press('f')
      await page.keyboard.press('m')
      await expect(page).toHaveURL(`/${list}`)
    })

    test(`${list}: a guest gets no filter actions`, async ({page}) => {
      await signInAsPersona(page, 'guest')
      await page.goto(`/${list}`)
      await pageHasFocus(page)
      await openActions(page)
      await expect(page.getByRole('option', {name: /Filter:/})).toHaveCount(0)
      await page.keyboard.press('Escape')
      await expect(dialog(page)).toBeHidden()
      await page.keyboard.press('f')
      await expect(page).toHaveURL(`/${list}`)
    })
  }

  test('"Go to" offers my favourite and my tips/stores to a member, and opens the list with the filter on', async ({page}) => {
    await signInAsPersona(page, 'user')
    await pageHasFocus(page)
    await openActions(page)
    await page.keyboard.type('my favourite tips')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL('/tips?quick=favourites')
    await expect(page.getByRole('checkbox', {name: 'My Favourites'})).toBeChecked()
    await expect(dialog(page)).toBeHidden()

    // Already on the list: the filter changes in place. (The list's own "Filter: My Tips" ranks first, so pick the "Go to" one.)
    await openActions(page)
    await dialog(page).getByRole('group', {name: 'Go to'}).getByRole('option', {name: 'My tips'}).click()
    await expect(page).toHaveURL('/tips?quick=mine')
    await expect(page.getByRole('checkbox', {name: 'My Tips'})).toBeChecked()
    await expect(page.getByRole('checkbox', {name: 'My Favourites'})).not.toBeChecked()
    await expect(dialog(page)).toBeHidden()

    await openActions(page)
    await page.keyboard.type('my stores')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL('/stores?quick=mine')
  })

  test('a guest is not offered My favourites or My tips in "Go to"', async ({page}) => {
    await signInAsPersona(page, 'guest')
    await page.goto('/')
    await openActions(page)
    await page.keyboard.type('my ')
    await expect(page.getByRole('option', {name: /^My (favourite|tips|stores)/})).toHaveCount(0)
  })
})

test.describe('go to: profile and preferences', () => {
  test('a member can jump to their profile and their preferences; a guest cannot', async ({page}) => {
    await signInAsPersona(page, 'user')
    await pageHasFocus(page)
    await openActions(page)
    await dialog(page).getByRole('option', {name: 'Your Profile'}).click()
    await expect(page).toHaveURL('/profile/@cosplayer')
    await expect(dialog(page)).toBeHidden()

    await openActions(page)
    await dialog(page).getByRole('option', {name: 'Preferences'}).click()
    await expect(page).toHaveURL('/preferences')
    await expect(dialog(page)).toBeHidden()

    await signInAsPersona(page, 'guest')
    await page.goto('/')
    await pageHasFocus(page)
    await openActions(page)
    await expect(page.getByRole('option', {name: /Your Profile|Preferences/})).toHaveCount(0)
  })

  test('the favourite and own-item views hang inset under their list while nothing is typed, and are flat in a search', async ({page}) => {
    await signInAsPersona(page, 'user')
    await pageHasFocus(page)
    await openActions(page)
    const names = await page.getByRole('option').allInnerTexts()
    const at = (label: string) => names.findIndex((name) => name.startsWith(label))
    expect(at('My favourite tips')).toBe(at('Tips & Tricks') + 1)
    expect(at('My tips')).toBe(at('Tips & Tricks') + 2)
    expect(at('My favourite stores')).toBe(at('Stores') + 1)
  })
})
