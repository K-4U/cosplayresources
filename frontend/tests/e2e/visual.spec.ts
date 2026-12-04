import {expect, test} from './fixtures/visual-mode'
import {CORE_PAGES, VIEWPORTS, waitUntilSettled} from './helpers/corePages'
import {openAs, seedBrowseData} from './helpers/browse'

/**
 * SCREENSHOT comparison of the core pages at phone / tablet / desktop width. Any visual change (a colour, spacing, a
 * moved or missing element) fails until the owner approves the new look: run the "Update visual baselines" workflow.
 *
 * Runs only in the `visual` project (E2E_VISUAL=1, on Linux in CI): baselines are rendered by CI's Linux Chromium,
 * so a screenshot taken on another OS would differ in the font and anti-aliasing and must not be compared.
 * Rendering is pinned by helpers/hermetic.ts (fixed clock, reduced motion, local icons, no font/CDN fetches).
 */
test.describe('@visual core pages', () => {
  test.beforeEach(async ({page}) => {
    await seedBrowseData(page)
  })

  for (const [viewportName, viewport] of Object.entries(VIEWPORTS)) {
    for (const core of CORE_PAGES) {
      test(`${core.name} at ${viewportName}`, async ({page}) => {
        await page.setViewportSize(viewport)
        await openAs(page, core.persona, core.path)
        await waitUntilSettled(page, core.ready(page))

        await expect(page).toHaveScreenshot(`${core.name}-${viewportName}.png`, {
          fullPage: true,
          stylePath: 'tests/e2e/visual.css',
        })
      })
    }
  }
})
