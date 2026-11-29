import {test as base, expect} from '@playwright/test'
import {routeFeaturedImages} from '../helpers/featured'
import {stubExternalServices} from '../helpers/externalServices'

type NavLayout = 'rail' | 'topnav'

type MockFixtures = {
  navLayout: NavLayout
}

export const test = base.extend<MockFixtures>({
  navLayout: ['rail', {option: true}],
  page: async ({page, navLayout}, use) => {
    await page.addInitScript(
      ({navLayout}) => {
        localStorage.setItem(
          'cosplay-settings',
          JSON.stringify({
            themeMode: 'light',
            defaultPage: 'home',
            tipsViewMode: 'grid',
            storesViewMode: 'grid',
            tipsSortBy: 'default',
            storesSortBy: 'default',
            language: 'en',
            tipWizardDisabled: false,
            navLayout,
            hasSeenPreferencesHint: true,
          }),
        )
      },
      {navLayout},
    )

    // The home page shows seeded featured photos; their CDN host is not part of the mock.
    await routeFeaturedImages(page)

    // Turnstile and the password breach check are answered locally so no test touches the network.
    await stubExternalServices(page)

    await use(page)
  },
})

export {expect}
