import {test, expect} from './fixtures/mock-mode'

test.describe('mock-mode shell and auth routes', () => {
  test('loads app shell for guest', async ({page}) => {
    await page.goto('/')

    await expect(page).toHaveURL('/')
    await expect(page.getByRole('navigation', {name: 'Navigation'})).toBeVisible()
    await expect(page.locator('a[href="/login"]')).toBeVisible()
  })

  test('renders login and signup pages', async ({page}) => {
    await page.goto('/login')
    await expect(page).toHaveURL('/login')
    await expect(page.getByRole('button', {name: 'Continue with Google'})).toBeVisible()
    await expect(page.getByRole('button', {name: 'Continue with Facebook'})).toBeVisible()

    await page.goto('/signup')
    await expect(page).toHaveURL('/signup')
    await expect(page.getByRole('button', {name: 'Continue with Google'})).toBeVisible()
  })

  test('redirects protected route to login for guest', async ({page}) => {
    await page.goto('/preferences')
    await expect(page).toHaveURL(/\/login\?redirect=\/preferences/)
    await expect(page.getByRole('button', {name: 'Continue with Google'})).toBeVisible()
  })

})
