import {test, expect} from './fixtures/mock-mode'
import {signInAsPersona} from './helpers/personas'

test.describe('mock-mode navigation', () => {
  test('shows rail layout when nav preference is rail', async ({page}) => {
    await page.goto('/')
    await expect(page.locator('.v-navigation-drawer')).toBeVisible()
    await expect(page.locator('.kraft-topnav')).toHaveCount(0)
  })

  test.describe('topnav layout', () => {
    test.use({navLayout: 'topnav'})

    test('shows topnav and hides rail drawer', async ({page}) => {
      await page.goto('/')
      await expect(page.locator('.kraft-topnav')).toBeVisible()
      await expect(page.locator('.v-navigation-drawer')).toHaveCount(0)
    })
  })

  test('guest is redirected away from admin route', async ({page}) => {
    await page.goto('/admin')
    await expect(page).toHaveURL(/\/login\?redirect=\/admin/)
  })

  test.describe('admin persona', () => {
    test.use({navLayout: 'topnav'})

    test('can open admin route', async ({page}) => {
      await signInAsPersona(page, 'admin')
      await page.getByRole('navigation', {name: 'Navigation'}).getByRole('link', {name: 'Admin', exact: true}).click()
      await expect(page).toHaveURL('/admin')
      await expect(page.getByRole('heading', {name: /admin/i})).toBeVisible()
    })

    test('can navigate key pages', async ({page}) => {
      await signInAsPersona(page, 'admin')

      await page.getByRole('link', {name: 'Stores', exact: true}).click()
      await expect(page).toHaveURL('/stores')

      await page.getByRole('link', {name: 'Tips & Tricks', exact: true}).click()
      await expect(page).toHaveURL('/tips')

      await page.getByRole('button', {name: 'User menu'}).click()
      await page.getByRole('link', {name: 'Preferences'}).click()
      await expect(page).toHaveURL('/preferences')

      await page.getByRole('button', {name: 'User menu'}).click()
      await page.getByRole('link', {name: 'Your Profile'}).click()
      await expect(page).toHaveURL('/profile/@admin')

      await page.getByRole('navigation', {name: 'Navigation'}).getByRole('link', {name: 'Admin', exact: true}).click()
      await expect(page).toHaveURL('/admin')
    })
  })
})
