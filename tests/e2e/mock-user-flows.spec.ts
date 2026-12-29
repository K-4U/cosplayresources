import {expect, test} from './fixtures/mock-mode'
import {signInAsPersona} from './helpers/personas'

test.describe('mock-mode news, profile, preferences, and access flows', () => {
  test('loads news list and opens seeded detail page', async ({page}) => {
    await page.goto('/news')

    await expect(page).toHaveURL('/news')
    await expect(page.getByRole('heading', {name: 'News'})).toBeVisible()
    await expect(page.getByRole('heading', {name: 'Mock runtime enabled'})).toBeVisible()

    await page.getByRole('heading', {name: 'Mock runtime enabled'}).click()
    await expect(page).toHaveURL('/news/mock-runtime-enabled')
    await expect(page.getByRole('link', {name: 'Back to News'})).toBeVisible()
    // The list shows this article in full too; during the route transition both views are in the DOM.
    await expect(page.getByText('This is seeded mock content.')).toHaveCount(1)
    await expect(page.getByText('This is seeded mock content.')).toBeVisible()
  })

  test('loads profile page for signed user (own profile)', async ({page}) => {
    await signInAsPersona(page, 'user')
    await page.waitForLoadState('domcontentloaded')
    await page.goto('/profile/%40cosplayer')

    await expect(page).toHaveURL(/\/profile\/(?:@|%40)cosplayer$/)
    await expect(page.locator('a[href="/profile/@cosplayer/edit"]')).toBeVisible()
    await expect(page.getByRole('link', {name: 'Edit Profile'})).toBeVisible()
  })

  test('loads profile page for signed admin (own profile)', async ({page}) => {
    await signInAsPersona(page, 'admin')
    await page.waitForLoadState('domcontentloaded')
    await page.goto('/profile/%40admin')

    await expect(page).toHaveURL(/\/profile\/(?:@|%40)admin$/)
    await expect(page.locator('a[href="/profile/@admin/edit"]')).toBeVisible()
    await expect(page.getByRole('link', {name: 'Edit Profile'})).toBeVisible()
  })

  test('loads profile edit page for signed user', async ({page}) => {
    await signInAsPersona(page, 'admin')
    await page.waitForLoadState('domcontentloaded')
    await page.goto('/profile/%40admin')
    await page.getByRole('link', {name: 'Edit Profile'}).click()

    await expect(page).toHaveURL(/\/profile\/(?:@|%40)admin\/edit$/)
    await expect(page.getByRole('link', {name: 'Cancel'})).toBeVisible()
    await expect(page.getByRole('button', {name: 'Save Changes'})).toBeVisible()
  })

  test('loads preferences page for signed user', async ({page}) => {
    await signInAsPersona(page, 'user')
    await page.goto('/preferences')

    await expect(page).toHaveURL('/preferences')
    await expect(page.locator('h1').filter({hasText: 'Preferences'})).toBeVisible()
    await expect(page.getByText('Default Page')).toBeVisible()
  })

  test('loads the security page (password, two-step verification, connected accounts) for signed user', async ({page}) => {
    await signInAsPersona(page, 'user')
    await page.goto('/preferences/security')

    await expect(page).toHaveURL('/preferences/security')
    await expect(page.getByRole('heading', {level: 2, name: 'Two-step verification'})).toBeVisible()
    await expect(page.getByText('Two-step verification', {exact: true}).first()).toBeVisible()
    await expect(page.getByRole('heading', {name: 'Change password'})).toBeVisible()
    await expect(page.getByRole('button', {name: 'Update password'})).toBeVisible()
  })

  test('logout route signs out and returns to login', async ({page}) => {
    await signInAsPersona(page, 'user')
    await page.goto('/logout')

    await expect(page).toHaveURL('/login')
    await expect(page.getByRole('button', {name: 'Sign in'})).toBeVisible()

    await page.goto('/preferences')
    await expect(page).toHaveURL(/\/login\?redirect=\/preferences/)
  })

  test('renders expected 403 forbidden messaging when visited directly', async ({page}) => {
    await page.goto('/403')

    await expect(page).toHaveURL('/403')
    await expect(page.getByText('403')).toBeVisible()
    await expect(page.getByRole('heading', {name: 'You shall not pass!'})).toBeVisible()
    await expect(page.getByText(
      /You don't have the ring for this one\.|This area is for admins only\. Begone!|Access denied\. Not all who wander are welcome here\.|Your cosplay isn't convincing enough to get in\./,
    )).toBeVisible()
    await expect(page.getByRole('link', {name: 'Go to home'})).toBeVisible()
    await expect(page.getByRole('button', {name: 'Go back'})).toBeVisible()
  })
})
