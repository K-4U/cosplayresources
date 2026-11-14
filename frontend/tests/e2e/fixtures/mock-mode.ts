import {test as base, expect} from '@playwright/test'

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

    await use(page)
  },
})

export {expect}
