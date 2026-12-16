import {expect, test} from './fixtures/mock-mode'
import {expectSignedIn, openLogin, submitLogin, SEEDED_PASSWORD} from './helpers/join'
import {signInAsPersona} from './helpers/personas'

/** Signing in or out brings the person back to the page they were on (a page that needs an account falls back to home). */

const PAGE = '/tips/tip-prime'

test.describe('return to the same page after signing in and out', () => {
  test('the header Sign in link remembers the page, and signing in returns to it', async ({page}) => {
    await page.goto(PAGE)
    await page.getByRole('link', {name: /^sign in$/i}).first().click()
    await expect(page).toHaveURL(new RegExp(`/login\\?redirect=${PAGE}$`))

    await submitLogin(page, 'cosplayer', SEEDED_PASSWORD)
    await expectSignedIn(page)
    await expect(page).toHaveURL(PAGE)
  })

  test('the home page keeps a plain /login link', async ({page}) => {
    await page.goto('/')
    await expect(page.getByRole('link', {name: /^sign in$/i}).first()).toHaveAttribute('href', '/login')
  })

  test('signing out on a public page stays on that page as a guest', async ({page}) => {
    await openLogin(page)
    await submitLogin(page, 'cosplayer', SEEDED_PASSWORD)
    await expectSignedIn(page)
    await page.goto(PAGE)

    await page.getByRole('button', {name: 'User menu'}).click()
    await page.getByRole('button', {name: 'Sign Out'}).click()

    await expect(page).toHaveURL(PAGE)
    await expect(page.getByRole('button', {name: 'User menu'})).toHaveCount(0)
  })

  test('signing out on a page that needs an account lands on home', async ({page}) => {
    await signInAsPersona(page, 'user')
    await page.goto('/preferences')
    await expect(page).toHaveURL('/preferences')

    await page.getByRole('button', {name: 'User menu'}).click()
    await page.getByRole('button', {name: 'Sign Out'}).click()

    await expect(page).toHaveURL('/')
    await expect(page.getByRole('button', {name: 'User menu'})).toHaveCount(0)
  })

  test('a plain /logout link still ends on the login page', async ({page}) => {
    await signInAsPersona(page, 'user')
    await page.goto('/logout')
    await expect(page).toHaveURL('/login')
  })

  test('an outside address in ?redirect is ignored', async ({page}) => {
    await signInAsPersona(page, 'user')
    await page.goto('/logout?redirect=//evil.example.com')
    await expect(page).toHaveURL('/')
  })
})
