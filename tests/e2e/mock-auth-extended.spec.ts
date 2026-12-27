import {expect, test} from './fixtures/mock-mode'
import {signInAsPersona} from './helpers/personas'
import {SIGNUP_WITH_INVITE} from './helpers/join'

test.describe('mock-mode extended auth and recovery flows', () => {
  test('shows non-prod badge on auth pages', async ({page}) => {
    await page.goto('/login')
    await expect(page.getByText('Non-production environment')).toBeVisible()

    await page.goto(SIGNUP_WITH_INVITE)
    await expect(page.getByText('Non-production environment')).toBeVisible()
  })

  test('shows error on invalid username/password login', async ({page}) => {
    await page.goto('/login')
    await page.getByRole('textbox', {name: 'Username or email'}).fill('cosplayer')
    await page.getByRole('textbox', {name: 'Password'}).fill('WrongPassword!')
    await page.getByRole('button', {name: 'Sign in'}).click()
    await expect(page.getByText('Incorrect username or password')).toBeVisible()
  })

  test('returns to originally requested page after successful login @smoke', async ({page}) => {
    await page.goto('/preferences')
    await expect(page).toHaveURL(/\/login\?redirect=\/preferences/)

    await page.getByRole('textbox', {name: 'Username or email'}).fill('cosplayer')
    await page.getByRole('textbox', {name: 'Password'}).fill('Password123!')
    await page.getByRole('button', {name: 'Sign in'}).click()

    await expect(page).toHaveURL('/preferences')
  })

  test('non-admin user is blocked from /admin with 403', async ({page}) => {
    await signInAsPersona(page, 'user')
    await page.goto('/admin')
    await expect(page).toHaveURL('/403')
  })

  test('can request forgot-password reset code and see success message', async ({page}) => {
    await page.goto('/forgot-password')
    await page.getByRole('button', {name: 'Request a password reset'}).click()
    await page.getByRole('textbox', {name: 'Email address'}).fill('cosplayer@example.com')
    await page.getByRole('button', {name: 'Send reset code'}).click()
    await expect(page.getByText("If an account exists for that email, we've sent a reset code.")).toBeVisible()
  })

  test('shows retry action when social redirect fails', async ({page}) => {
    await page.goto('/login')
    await page.evaluate(() => {
      window.__E2E_MOCK__?.setFlags({forceSocialRedirectFailure: true})
    })

    await page.getByRole('button', {name: 'Continue with Google'}).click()
    await expect(page.locator('.v-alert').filter({hasText: 'Retry'})).toBeVisible()
    await expect(page.getByRole('button', {name: 'Retry'})).toBeVisible()
  })
})
