import {expect, test} from './fixtures/mock-mode'

test.describe('mock-mode account auto-linking', () => {
  // Regression test for a prod incident (Sentry COSPLAYRESOURCES-FRONTEND-4/8): findLinkCandidate
  // used to flip `checkingCandidate` false as soon as it resolved, including on the auto-linked
  // path -- opening a render tick where CompleteProfileWizard's v-stepper mounted and was
  // immediately unmounted again, crashing Vuetify's dimension ResizeObserver effects mid-teardown
  // ("too much recursion" / "can't access property emitsOptions of null"). Pins that the page
  // survives the auto-linked path without ever surfacing a page/console error.
  test('auto-linked candidate on /complete-profile redirects home without crashing', async ({page}) => {
    const pageErrors: string[] = []
    page.on('pageerror', err => pageErrors.push(err.message))

    const consoleErrors: string[] = []
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })

    await page.goto('/login')
    await page.evaluate(() => {
      window.__E2E_MOCK__?.setCurrentUser('newgooglesignup')
      window.__E2E_MOCK__?.setFlags({autoLinkTargetUsername: 'cosplayer'})
    })

    // The shadow user has no Profile/passwordSetAt, so the router guard sends it to
    // /complete-profile, which then silently re-links to 'cosplayer' and redirects home.
    await page.goto('/')
    await expect(page).toHaveURL('/')

    expect(pageErrors).toEqual([])
    expect(consoleErrors).toEqual([])
  })
})
