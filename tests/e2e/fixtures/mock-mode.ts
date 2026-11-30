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
        // Per-module settings cache (see src/utils/moduleSettings.ts): `{[AppModule.key]: values}`.
        localStorage.setItem(
          'cosplay-module-settings',
          JSON.stringify({
            User: {themeMode: 'light', defaultPage: 'home', language: 'en', navLayout, hasSeenPreferencesHint: true},
            Tip: {viewMode: 'grid', sortBy: 'default', wizardDisabled: false},
            Store: {viewMode: 'grid', sortBy: 'default'},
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
