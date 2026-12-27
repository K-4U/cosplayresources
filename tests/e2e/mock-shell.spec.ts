import {test, expect} from './fixtures/mock-mode'
import {seedBrowseData, openAs} from './helpers/browse'
import {SIGNUP_WITH_INVITE} from './helpers/join'

test.describe('mock-mode shell and auth routes', () => {
  test('loads app shell for guest @smoke', async ({page}) => {
    await page.goto('/')

    await expect(page).toHaveURL('/')
    await expect(page.getByRole('navigation', {name: 'Navigation'})).toBeVisible()
    await expect(page.locator('a[href="/login"]')).toBeVisible()
  })

  test('renders login and signup pages @smoke', async ({page}) => {
    await page.goto('/login')
    await expect(page).toHaveURL('/login')
    await expect(page.getByRole('button', {name: 'Continue with Google'})).toBeVisible()
    // Facebook sign-in is disabled (see amplify/modules/users/auth/auth-providers.ts)
    await expect(page.getByRole('button', {name: 'Continue with Facebook'})).toHaveCount(0)

    await page.goto(SIGNUP_WITH_INVITE)
    await expect(page).toHaveURL('/signup')
    await expect(page.getByRole('button', {name: 'Continue with Google'})).toBeVisible()
  })

  test('redirects protected route to login for guest @smoke', async ({page}) => {
    await page.goto('/preferences')
    await expect(page).toHaveURL(/\/login\?redirect=\/preferences/)
    await expect(page.getByRole('button', {name: 'Continue with Google'})).toBeVisible()
  })

  test('an unread notification puts a count in the tab title and a red dot on the favicon', async ({page}) => {
    const sentAt = new Date().toISOString()
    await seedBrowseData(page, {
      Notification: [{
        id: 'n-unread', module: 'Tip', type: 'upvoteMilestone', targetKind: 'tip', targetId: 'tip-1',
        targetKey: 'Tip#tip#tip-1', params: JSON.stringify({count: 10}), sentAt, expiresAt: 4102444800,
        owner: 'mock-user-editor', createdAt: sentAt, updatedAt: sentAt,
      }],
    })
    await openAs(page, 'user', '/')

    const iconHrefs = () => page.locator('link[rel~="icon"]').evaluateAll(links => links.map(link => link.getAttribute('href')))
    await expect(page).toHaveTitle(/^\(1\) /)
    await expect.poll(iconHrefs).toEqual([expect.stringMatching(/^data:image\/png;base64,/), expect.stringMatching(/^data:image\/png;base64,/)])
  })

  test('the favicon is the logo when nothing is unread', async ({page}) => {
    await page.goto('/')
    const hrefs = await page.locator('link[rel~="icon"]').evaluateAll(links => links.map(link => link.getAttribute('href')))
    expect(hrefs).toEqual(['/favicon.ico', '/pwa-64x64.png'])
    for (const href of hrefs) expect((await page.request.get(href!)).ok()).toBe(true)
  })
})
