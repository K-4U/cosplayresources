import {expect, test} from './fixtures/mock-mode'
import {signInAsPersona} from './helpers/personas'
import type {Page} from '@playwright/test'

const moduleAdminRoutes = [
  '/admin/news',
  '/admin/stores',
  '/admin/feedback',
  '/admin/tips',
  '/admin/users',
  '/admin/news/add',
  '/admin/news/news-1',
  '/admin/featured',
  '/admin/featured/add',
  '/admin/featured/featured-sakura',
]

// Admin pages that open for Moderators (they hold the `admin` action on Featured and the `review` action on Feedback, the feedback queue only).
const featuredAdminRoutes = ['/admin/featured', '/admin/featured/add', '/admin/featured/featured-sakura']
// Admin pages that stay closed for Moderators.
const adminOnlyRoutes = ['/admin/news', '/admin/stores', '/admin/tips', '/admin/users', '/admin/news/add', '/admin/news/news-1']

const allProtectedAdminRoutes = ['/admin', ...moduleAdminRoutes]

function loginRedirectPattern(route: string) {
  return new RegExp(`/login\\?redirect=${route.replace(/\//g, '\\/')}`)
}

test.describe('mock-mode admin routes', () => {
  test.describe('guest access', () => {
    test.beforeEach(async ({page}) => {
      await signInAsPersona(page, 'guest')
    })

    for (const route of allProtectedAdminRoutes) {
      test(`guest denied from ${route}`, async ({page}) => {
        await page.goto(route)

        if (page.url().includes('/403')) {
          await expect(page).toHaveURL('/403')
          await expect(page.getByRole('heading', {name: /You shall not pass!/i})).toBeVisible()
          return
        }

        await expect(page).toHaveURL(loginRedirectPattern(route))
        await expect(page.getByRole('button', {name: 'Continue with Google'})).toBeVisible()
      })
    }
  })

  test.describe('signed non-admin access', () => {
    test.beforeEach(async ({page}) => {
      await signInAsPersona(page, 'user')
    })

    for (const route of allProtectedAdminRoutes) {
      test(`signed non-admin denied from ${route}`, async ({page}) => {
        await page.goto(route)

        await expect(page).toHaveURL('/403')
        await expect(page.getByRole('heading', {name: /You shall not pass!/i})).toBeVisible()
        await expect(page.getByRole('link', {name: /Go to home/i})).toBeVisible()
      })
    }
  })

  test.describe('signed admin access', () => {
    test.beforeEach(async ({page}) => {
      await signInAsPersona(page, 'admin')
    })

    const adminRouteChecks = {
      '/admin': async (page: Page) => {
        await expect(page.getByRole('heading', {name: /Admin Dashboard/i})).toBeVisible()
        await expect(page.getByRole('navigation', {name: 'Navigation'})).toBeVisible()
      },
      '/admin/news': async (page: Page) => {
        await expect(page.getByRole('heading', {name: /News Management/i})).toBeVisible()
        await expect(page.getByRole('link', {name: /Write News/i})).toBeVisible()
      },
      '/admin/stores': async (page: Page) => {
        await expect(page.getByRole('heading', {name: /All Stores/i})).toBeVisible()
        await expect(page.getByText('Name', {exact: true})).toBeVisible()
      },
      '/admin/feedback': async (page: Page) => {
        await expect(page.getByRole('heading', {level: 1, name: 'Feedback review'})).toBeVisible()
      },
      '/admin/tips': async (page: Page) => {
        await expect(page.getByRole('heading', {name: /All Tips/i})).toBeVisible()
        await expect(page.getByText('Skill', {exact: true})).toBeVisible()
      },
      '/admin/users': async (page: Page) => {
        await expect(page.getByRole('heading', {name: /User Management/i})).toBeVisible()
        await expect(page.getByText('Pronouns', {exact: true})).toBeVisible()
      },
      '/admin/news/add': async (page: Page) => {
        await expect(page.getByRole('textbox', {name: 'Title'})).toBeVisible()
        await expect(page.getByRole('button', {name: 'Save'})).toBeVisible()
      },
      '/admin/featured': async (page: Page) => {
        await expect(page.getByRole('heading', {level: 1, name: 'Featured Cosplay'})).toBeVisible()
        await expect(page.getByRole('heading', {level: 2, name: 'On the home page (4 of 12)'})).toBeVisible()
      },
      '/admin/featured/add': async (page: Page) => {
        await expect(page.getByRole('heading', {level: 1, name: 'Add featured photo'})).toBeVisible()
        await expect(page.getByRole('button', {name: 'Save'})).toBeVisible()
      },
      '/admin/featured/featured-sakura': async (page: Page) => {
        await expect(page.getByRole('heading', {level: 1, name: 'Edit featured photo'})).toBeVisible()
        await expect(page.getByRole('textbox', {name: 'Character'})).toHaveValue('Sailor Mercury')
      },
    } as const

    for (const [route, check] of Object.entries(adminRouteChecks)) {
      test(`signed admin can open ${route}`, async ({page}) => {
        await page.goto(route)

        await expect(page).toHaveURL(route)
        await check(page)
      })
    }

    test('signed admin can open existing news detail route', async ({page}) => {
      await page.goto('/admin/news/news-1')

      await expect(page).toHaveURL('/admin/news/mock-runtime-enabled')
      await expect(page.getByRole('textbox', {name: 'Title'})).toHaveValue('Mock runtime enabled')
      // A published item has no "save draft": it autosaves, and "Publish changes" waits for a change.
      await expect(page.getByRole('button', {name: 'Publish changes'})).toBeDisabled()
    })
  })
  test.describe('signed moderator access', () => {
    test.beforeEach(async ({page}) => {
      await signInAsPersona(page, 'moderator')
    })

    for (const route of featuredAdminRoutes) {
      test(`moderator can open ${route}`, async ({page}) => {
        await page.goto(route)

        await expect(page).toHaveURL(route)
        await expect(page.getByRole('heading', {level: 1})).toHaveCount(1)
        await expect(page.getByRole('heading', {level: 1, name: /Featured Cosplay|featured photo/})).toBeVisible()
      })
    }

    test('moderator can open /admin/feedback (store review)', async ({page}) => {
      await page.goto('/admin/feedback')

      await expect(page).toHaveURL('/admin/feedback')
      await expect(page.getByRole('heading', {level: 1, name: 'Feedback review'})).toBeVisible()
    })

    for (const route of adminOnlyRoutes) {
      test(`moderator denied from ${route}`, async ({page}) => {
        await page.goto(route)

        await expect(page).toHaveURL('/403')
        await expect(page.getByRole('heading', {name: /You shall not pass!/i})).toBeVisible()
      })
    }

    test('moderator can open the /admin hub, which lists only the Featured, Feedback and Metrics review cards', async ({page}) => {
      await page.goto('/admin')

      await expect(page).toHaveURL('/admin')
      await expect(page.getByRole('heading', {name: /Admin Dashboard/i})).toBeVisible()
      // The overview row above the cards holds KPI tiles (links too: the backlog tile points at /admin/feedback); not cards.
      const cards = page.locator('main a[href^="/admin/"]:not([href^="/admin/metrics"]):not(:has([data-testid^="admin-tile-"])), main a[href="/admin/metrics"]:has-text("Site metrics")')
      await expect(cards).toHaveCount(3)
      await expect(page.locator('main a[href="/admin/news"]')).toHaveCount(0)
      await expect(page.getByRole('link', {name: /Site metrics/})).toBeVisible()
      await expect(page.locator('main a[href="/admin/featured"]')).toContainText('Featured Cosplay')
      await expect(page.locator('main a[href="/admin/featured"]')).toContainText('Choose which cosplay photos appear on the home page.')
      await expect(page.locator('main a[href="/admin/feedback"]').filter({hasText: 'Feedback review'})).toHaveCount(1)
    })

    test('moderator reaches the featured list from the hub', async ({page}) => {
      await page.goto('/admin')
      await page.getByRole('link', {name: /Featured Cosplay/}).click()

      await expect(page).toHaveURL('/admin/featured')
      await expect(page.getByRole('heading', {level: 1, name: 'Featured Cosplay'})).toBeVisible()
    })
  })

  test.describe('admin hub', () => {
    test('admin sees the Featured card next to the others', async ({page}) => {
      await signInAsPersona(page, 'admin')
      await page.goto('/admin')

      await expect(page.locator('main a[href="/admin/featured"]')).toContainText('Featured Cosplay')
      await expect(page.locator('main a[href^="/admin/"]')).not.toHaveCount(1)
    })
  })

  test.describe('Admin nav link in the top navigation', () => {
    const adminLink = (page: Page) =>
      page.getByRole('navigation', {name: 'Navigation'}).getByRole('link', {name: 'Admin', exact: true})

    for (const persona of ['moderator', 'admin'] as const) {
      test(`${persona} sees the Admin link and it opens the hub`, async ({page}) => {
        await signInAsPersona(page, persona)

        await expect(adminLink(page)).toBeVisible()
        await adminLink(page).click()
        await expect(page).toHaveURL('/admin')
        await expect(page.getByRole('heading', {name: /Admin Dashboard/i})).toBeVisible()
      })
    }

    test('a regular user does not see the Admin link', async ({page}) => {
      await signInAsPersona(page, 'user')

      await expect(page.getByRole('navigation', {name: 'Navigation'})).toBeVisible()
      await expect(adminLink(page)).toHaveCount(0)
    })

    test('a guest does not see the Admin link', async ({page}) => {
      await page.goto('/')

      await expect(page.getByRole('navigation', {name: 'Navigation'})).toBeVisible()
      await expect(adminLink(page)).toHaveCount(0)
    })
  })
})
