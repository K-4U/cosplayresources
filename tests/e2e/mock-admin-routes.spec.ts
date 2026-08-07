import {expect, test} from './fixtures/mock-mode'
import {signInAsPersona} from './helpers/personas'
import type {Page} from '@playwright/test'

const moduleAdminRoutes = [
  '/admin/news',
  '/admin/stores',
  '/admin/tips',
  '/admin/users',
  '/admin/news/add',
  '/admin/news/news-1',
]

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

      await expect(page).toHaveURL('/admin/news/news-1')
      await expect(page.getByRole('textbox', {name: 'Title'})).toHaveValue('Mock runtime enabled')
      await expect(page.getByRole('button', {name: 'Save'})).toBeVisible()
    })
  })
})
