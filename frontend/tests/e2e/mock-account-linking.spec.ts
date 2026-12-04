import {expect, test} from './fixtures/mock-mode'

test.describe('mock-mode account linking', () => {
  // Regression test for a prod incident (Sentry COSPLAYRESOURCES-FRONTEND-4/8): the render chain
  // on /complete-profile used to open a tick where CompleteProfileWizard's v-stepper mounted and
  // was immediately unmounted again, crashing Vuetify's dimension ResizeObserver effects mid-teardown
  // ("too much recursion" / "can't access property emitsOptions of null"). findLinkCandidate must
  // keep the spinner up until it resolves, then show the verify-method picker -- never the wizard.
  test('existing-account candidate on /complete-profile shows the verify picker without crashing', async ({page}) => {
    const pageErrors: string[] = []
    page.on('pageerror', err => pageErrors.push(err.message))

    const consoleErrors: string[] = []
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })

    await page.goto('/login')
    await page.evaluate(() => {
      window.__E2E_MOCK__?.setCurrentUser('newgooglesignup')
      window.__E2E_MOCK__?.setFlags({
        linkCandidate: {maskedUsername: 'co***r', hasPassword: true, linkedProviders: ['google']},
      })
    })

    // The shadow user has no Profile/passwordSetAt, so the router guard sends it to
    // /complete-profile, which offers the existing account's methods instead of linking silently.
    // Navigate in-app: a full page load would reset the in-memory mock flags set above.
    await page.evaluate(() => {
      const app = (document.querySelector('#app') as (Element & {__vue_app__?: {config: {globalProperties: {$router: {push: (to: string) => Promise<unknown>}}}}}) | null)?.__vue_app__
      return app?.config.globalProperties.$router.push('/')
    })
    await expect(page).toHaveURL(/\/complete-profile/)
    await expect(page.getByRole('button', {name: 'Sign in with Google'})).toBeVisible()
    // toHaveCount retries; a strict-mode locator error would not (during the route transition two views coexist).
    const password = page.getByRole('textbox', {name: 'Password'})
    await expect(password).toHaveCount(1)
    await expect(password).toBeVisible()

    expect(pageErrors).toEqual([])
    expect(consoleErrors).toEqual([])
  })
})
