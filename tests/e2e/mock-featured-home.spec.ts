import type {Locator, Page} from '@playwright/test'
import {expect, test} from './fixtures/mock-mode'
import {fixRandom, makeEntry, routeFeaturedImages, seedFeatured} from './helpers/featured'
import {signInAsPersona} from './helpers/personas'

const INTERVAL_MS = 6000
// Seeded active entries in display order (src/testing/e2e-mock/state.ts): sakura, kai, mira, theo.
const ACTIVE_COUNT = 4

const showcase = (page: Page) => page.getByRole('region', {name: 'Featured cosplay photos'})
// Arrows are Vuetify's own; the dots use Vuetify's own (English) labels but live in the overlay chip with the pause button.
const toggleBtn = (page: Page) => page.getByTestId('featured-toggle')
const dots = (page: Page) => page.getByRole('button', {name: /^Carousel slide \d+ of \d+$/})
const nextBtn = (page: Page) => page.getByRole('button', {name: 'Next visual'})
const prevBtn = (page: Page) => page.getByRole('button', {name: 'Previous visual'})
const slides = (page: Page) => page.getByTestId('featured-slide')

/** Index (0-based) of the delimiter dot marked as current (Vuetify gives it the `v-btn--active` class). */
const expectCurrent = (page: Page, index: number) =>
  expect(dots(page).nth(index)).toHaveClass(/v-btn--active/)

const caption = (page: Page) => page.getByTestId('featured-caption')

type Box = {x: number; y: number; width: number; height: number}
const expectInside = (inner: Box, outer: Box) => {
  expect(inner.x).toBeGreaterThanOrEqual(outer.x - 0.5)
  expect(inner.y).toBeGreaterThanOrEqual(outer.y - 0.5)
  expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width + 0.5)
  expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height + 0.5)
}
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const photoOf = (slide: Locator) => slide.locator('img')

/**
 * Loads the home page under Playwright's clock and freezes time shortly after the mount, with the mouse outside the
 * carousel. The first automatic advance is then less than INTERVAL_MS away, so `runFor(INTERVAL_MS)` moves exactly one
 * slide, and so does every further `runFor(INTERVAL_MS)`.
 */
async function loadWithClock(page: Page, startIndex = 0) {
  await fixRandom(page, startIndex / ACTIVE_COUNT)
  await page.clock.install()
  await page.goto('/')
  await expect(showcase(page)).toBeVisible()
  await expectCurrent(page, startIndex)
  const now = await page.evaluate(() => Date.now())
  await page.clock.pauseAt(now + 50)
  await page.mouse.move(0, 0)
}

async function dispatchPointer(locator: Locator, type: 'pointerenter' | 'pointerleave', pointerType: string) {
  await locator.evaluate(
    (element, args) => element.dispatchEvent(new PointerEvent(args.type, {pointerType: args.pointerType, bubbles: false})),
    {type, pointerType},
  )
}

test.describe('mock-mode featured showcase on the home page', () => {
  test.describe('top navigation', () => {
    test('guest sees the hero with the carousel and exactly one h1', async ({page}) => {
      await page.goto('/')

      await expect(page.getByRole('heading', {level: 1})).toHaveCount(1)
      await expect(page.getByRole('heading', {level: 1})).toContainText('Elevate Your')
      await expect(page.getByRole('link', {name: 'Explore Stores'})).toBeVisible()
      await expect(page.getByRole('link', {name: 'Get Tips'})).toBeVisible()
      await expect(page.getByRole('main').getByRole('link', {name: 'Create account'})).toHaveAttribute('href', '/signup')
      await expect(showcase(page)).toBeVisible()
      await expect(dots(page)).toHaveCount(ACTIVE_COUNT)
      await expect(page.getByTestId('featured-fallback')).toHaveCount(0)
    })

    test('signed-in user sees "Welcome back!" with the carousel and no marketing actions', async ({page}) => {
      await signInAsPersona(page, 'user')

      await expect(page.getByRole('heading', {level: 1})).toHaveCount(1)
      await expect(page.getByRole('heading', {level: 1, name: 'Welcome back!'})).toBeVisible()
      await expect(showcase(page)).toBeVisible()
      await expect(dots(page)).toHaveCount(ACTIVE_COUNT)
      // The module cards below have their own links; the intro itself carries no calls to action.
      const intro = page.locator('.dashboard-intro')
      // Besides the showcase's links the intro holds the quick actions (add a store, share a tip): shortcuts, not marketing.
      const quickActions = intro.getByTestId('dashboard-quick-actions').getByRole('link')
      await expect(quickActions).toHaveText(['Add a store', 'Share a tip'])
      await expect(intro.getByRole('link')).toHaveCount(
        (await intro.getByTestId('featured-showcase').getByRole('link').count()) + (await quickActions.count()),
      )
      await expect(intro.getByRole('link', {name: /Explore Stores|Get Tips|Create account/})).toHaveCount(0)
      await expect(intro.getByRole('button', {name: /Explore Stores|Get Tips/})).toHaveCount(0)
      await expect(page.getByRole('group', {name: 'Primary actions'})).toHaveCount(0)
      await expect(page.getByText('Elevate Your')).toHaveCount(0)
    })
  })

  test.describe('markup and accessibility', () => {
    test('region, slide semantics and the random start slide', async ({page}) => {
      await fixRandom(page, 0.5) // floor(0.5 * 4) = slide 3
      await page.goto('/')

      const region = showcase(page)
      await expect(region).toHaveAttribute('aria-roledescription', 'carousel')
      await expect(region).toHaveAttribute('data-testid', 'featured-showcase')

      await expect(slides(page)).toHaveCount(ACTIVE_COUNT)
      for (let i = 0; i < ACTIVE_COUNT; i++) {
        const slide = slides(page).nth(i)
        await expect(slide).toHaveAttribute('role', 'group')
        await expect(slide).toHaveAttribute('aria-roledescription', 'slide')
        await expect(slide).toHaveAttribute('aria-label', `${i + 1} of ${ACTIVE_COUNT}`)
      }

      // Only the current slide is displayed; the others are display:none.
      await expectCurrent(page, 2)
      await expect(slides(page).nth(2)).toBeVisible()
      await expect(slides(page).filter({visible: true})).toHaveCount(1)
      await expect(photoOf(slides(page).nth(2))).toHaveAttribute('alt', 'Mira Voss in a handmade armour set')
      await expect(photoOf(slides(page).nth(2))).toBeVisible()
      await expect(dots(page).nth(2)).toHaveAttribute('aria-label', 'Carousel slide 3 of 4')
    })

    test("uses Vuetify's own arrows, small dots and a pause button in one chip inside the overlay", async ({page}) => {
      await page.goto('/')

      await expect(prevBtn(page)).toBeVisible()
      await expect(nextBtn(page)).toBeVisible()
      await expect(dots(page)).toHaveCount(ACTIVE_COUNT)
      await expect(dots(page).nth(2)).toHaveAttribute('aria-label', 'Carousel slide 3 of 4')
      // The carousel's own delimiter band is off: the dots and the pause button sit in the chip in the v-overlay.
      await expect(page.locator('.v-carousel__controls')).toHaveCount(0)
      const chip = page.getByTestId('featured-overlay').getByTestId('featured-dots')
      await expect(chip).toBeVisible()
      await expect(chip.getByRole('button', {name: 'Pause slideshow'})).toBeVisible()
      await expect(chip.getByRole('button', {name: /^Carousel slide/})).toHaveCount(ACTIVE_COUNT)
      // Small dots: 28px segmented buttons (same look as the grid/list switch), above the 24px WCAG 2.2 minimum.
      const dot = (await dots(page).first().boundingBox())!
      expect(dot.width).toBeGreaterThanOrEqual(24)
      expect(dot.width).toBeLessThanOrEqual(28)
      expect(dot.height).toBeGreaterThanOrEqual(24)
      expect(dot.height).toBeLessThanOrEqual(28)
    })

    test('live region is off while cycling and polite after the user navigates', async ({page}) => {
      await fixRandom(page, 0)
      await page.goto('/')

      const live = page.getByTestId('featured-live-region')
      await expect(live).toHaveAttribute('aria-live', 'off')

      await nextBtn(page).click()
      await expect(live).toHaveAttribute('aria-live', 'polite')
    })

    test('live region announces only "n of N" and the photo description, never credits or link names', async ({page}) => {
      await fixRandom(page, 0)
      await page.goto('/')
      await nextBtn(page).click()

      const live = page.getByTestId('featured-live-region')
      await expect(live).toHaveText('2 of 4. Kai Draven cosplaying Geralt in a forest')
      await expect(live.getByRole('link')).toHaveCount(0)
      // It is the only live region of the showcase: the frame itself (credits, links) is not atomic/live.
      await expect(showcase(page).locator('[aria-live]')).toHaveCount(1)
      await expect(showcase(page).locator('[aria-atomic="true"]')).toHaveCount(1)
    })

    test('keyboard: the carousel controls come before the credit links in the tab order', async ({page}) => {
      await fixRandom(page, 0)
      await page.goto('/')
      await expect(showcase(page)).toBeVisible()

      await page.getByRole('link', {name: 'Get Tips'}).focus()
      const stops: string[] = []
      for (let i = 0; i < 12; i++) {
        await page.keyboard.press('Tab')
        stops.push(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? ''))
        if (stops.at(-1) === 'Sakura on Instagram (opens in new tab)') break
      }

      const firstLink = stops.findIndex((label) => label.startsWith('Sakura on'))
      expect(firstLink).toBeGreaterThan(0)
      const controls = stops.filter((label) => label === 'Previous visual' || label === 'Next visual' || label.startsWith('Carousel slide'))
      expect(controls.length).toBeGreaterThanOrEqual(2)
      // Every carousel control seen so far was reached before the first credit link.
      expect(stops.slice(0, firstLink).filter((label) => label === 'Previous visual' || label === 'Next visual').length).toBe(2)
      expect(stops.slice(0, firstLink).some((label) => label.startsWith('Carousel slide'))).toBe(true)
      // The pause button is also reached before the credit links.
      expect(stops.slice(0, firstLink)).toContain('Pause slideshow')
    })
  })

  test.describe('caption, credits and links', () => {
    test.beforeEach(async ({page}) => {
      await fixRandom(page, 0)
      await page.goto('/')
      await expect(showcase(page)).toBeVisible()
    })

    test('member cosplayer: title, event and year, CR profile link and Instagram from the profile', async ({page}) => {
      await expectCurrent(page, 0)

      await expect(caption(page)).toContainText('Sailor Mercury')
      await expect(caption(page)).toContainText('Comic Con, 2025')

      const cosplayer = page.getByTestId('featured-credit-cosplayer')
      await expect(cosplayer).toContainText('Cosplayer')
      await expect(cosplayer).toContainText('Sakura')
      const crLink = cosplayer.getByTestId('featured-link-cr')
      await expect(crLink).toHaveAttribute('href', '/profile/@sakura_cos')
      await expect(crLink).toHaveAccessibleName('Sakura on Cosplay Resources')

      const instagram = cosplayer.getByTestId('featured-link-instagram')
      await expect(instagram).toHaveAttribute('href', 'https://instagram.com/sakura_cos')
      await expect(instagram).toHaveAttribute('target', '_blank')
      await expect(instagram).toHaveAttribute('rel', 'noopener noreferrer')
      await expect(instagram).toHaveAccessibleName('Sakura on Instagram (opens in new tab)')

      // No photographer and no post link on this entry.
      await expect(page.getByTestId('featured-credit-photographer')).toHaveCount(0)
      await expect(page.getByTestId('featured-post-link')).toHaveCount(0)
    })

    test('free-text cosplayer with a handle, photographer and post link', async ({page}) => {
      await dots(page).nth(1).click()
      await expectCurrent(page, 1)

      await expect(caption(page)).toContainText('Geralt')
      await expect(caption(page)).toContainText('Dutch Comic Con, 2024')

      const cosplayer = page.getByTestId('featured-credit-cosplayer')
      await expect(cosplayer).toContainText('Kai Draven')
      await expect(cosplayer.getByTestId('featured-link-cr')).toHaveCount(0)
      await expect(cosplayer.getByTestId('featured-link-instagram')).toHaveAttribute('href', 'https://instagram.com/kai.draven')

      const photographer = page.getByTestId('featured-credit-photographer')
      await expect(photographer).toContainText('Photographer')
      await expect(photographer).toContainText('Lena Lens')
      await expect(photographer.getByTestId('featured-link-cr')).toHaveCount(0)
      const photographerLink = photographer.getByTestId('featured-link-instagram')
      await expect(photographerLink).toHaveAttribute('href', 'https://instagram.com/lena.lens')
      await expect(photographerLink).toHaveAccessibleName('Lena Lens on Instagram (opens in new tab)')

      const post = page.getByTestId('featured-post-link')
      await expect(post).toHaveAttribute('href', 'https://www.instagram.com/p/AbC123/')
      await expect(post).toHaveAttribute('target', '_blank')
      await expect(post).toHaveAttribute('rel', 'noopener noreferrer')
      await expect(post).toHaveAccessibleName('View this photo on Instagram (opens in new tab)')
    })

    test('free-text cosplayer without a handle is plain text; entry without character shows the event only', async ({page}) => {
      await dots(page).nth(2).click()
      await expectCurrent(page, 2)

      await expect(caption(page)).toContainText('FACTS')
      const cosplayer = page.getByTestId('featured-credit-cosplayer')
      await expect(cosplayer).toContainText('Mira Voss')
      await expect(cosplayer.getByRole('link')).toHaveCount(0)
      await expect(page.getByTestId('featured-credit-photographer')).toHaveCount(0)
    })

    test('member photographer links to their profile; their profile has no Instagram', async ({page}) => {
      await dots(page).nth(3).click()
      await expectCurrent(page, 3)

      await expect(caption(page)).toContainText('Gandalf')
      await expect(caption(page)).toContainText('2023')

      const cosplayer = page.getByTestId('featured-credit-cosplayer')
      await expect(cosplayer.getByTestId('featured-link-instagram')).toHaveAttribute('href', 'https://instagram.com/theo_b')

      const photographer = page.getByTestId('featured-credit-photographer')
      await expect(photographer).toContainText('Maker Two')
      await expect(photographer.getByTestId('featured-link-cr')).toHaveAttribute('href', '/profile/@maker2')
      await expect(photographer.getByTestId('featured-link-instagram')).toHaveCount(0)
    })

    test('the CR profile link navigates to the member profile', async ({page}) => {
      await page.getByTestId('featured-link-cr').click()
      await expect(page).toHaveURL('/profile/@sakura_cos')
    })
  })

  test.describe('manual navigation', () => {
    test('previous, next and dots move through the slides and wrap around', async ({page}) => {
      await fixRandom(page, 0)
      await page.goto('/')
      await expectCurrent(page, 0)

      await nextBtn(page).click()
      await expectCurrent(page, 1)
      await prevBtn(page).click()
      await expectCurrent(page, 0)
      await prevBtn(page).click()
      await expectCurrent(page, ACTIVE_COUNT - 1)
      await nextBtn(page).click()
      await expectCurrent(page, 0)

      await dots(page).nth(2).click()
      await expectCurrent(page, 2)
      await expect(slides(page).nth(2)).toBeVisible()
      await expect(caption(page)).toContainText('FACTS')
    })

    test('keyboard: the arrow buttons work with Enter and Space', async ({page}) => {
      await fixRandom(page, 0)
      await page.goto('/')

      await nextBtn(page).focus()
      await page.keyboard.press('Enter')
      await expectCurrent(page, 1)
      await page.keyboard.press('Space')
      await expectCurrent(page, 2)
    })
  })

  test.describe('auto-cycle and pause rules', () => {
    test('the pause button stops the cycle and Play resumes it', async ({page}) => {
      await loadWithClock(page, 0)

      await expect(toggleBtn(page)).toHaveAttribute('aria-label', 'Pause slideshow')
      await toggleBtn(page).click()
      await expect(toggleBtn(page)).toHaveAttribute('aria-label', 'Play slideshow')
      await page.mouse.move(0, 0)
      await page.clock.runFor(INTERVAL_MS * 3)
      await expectCurrent(page, 0)

      await toggleBtn(page).click()
      await expect(toggleBtn(page)).toHaveAttribute('aria-label', 'Pause slideshow')
      await page.mouse.move(0, 0)
      await page.clock.runFor(INTERVAL_MS)
      await expectCurrent(page, 1)
    })

    test('an explicit Play wins over hover and over an earlier manual navigation', async ({page}) => {
      await loadWithClock(page, 0)

      await nextBtn(page).click() // manual navigation stops the cycle...
      await expectCurrent(page, 1)
      await expect(toggleBtn(page)).toHaveAttribute('aria-label', 'Play slideshow')
      await toggleBtn(page).click() // ...and Play resumes it, even while the pointer is still over the carousel
      await expect(toggleBtn(page)).toHaveAttribute('aria-label', 'Pause slideshow')
      await page.clock.runFor(INTERVAL_MS)
      await expectCurrent(page, 2)
    })

    test('advances every 6 seconds and wraps around', async ({page}) => {
      await loadWithClock(page, 0)

      await page.clock.runFor(INTERVAL_MS)
      await expectCurrent(page, 1)
      await page.clock.runFor(INTERVAL_MS)
      await expectCurrent(page, 2)
      await page.clock.runFor(INTERVAL_MS)
      await expectCurrent(page, 3)
      await page.clock.runFor(INTERVAL_MS)
      await expectCurrent(page, 0)
    })

    test('manual navigation with the arrow buttons stops the cycle for the rest of the visit', async ({page}) => {
      await loadWithClock(page, 0)

      await nextBtn(page).click()
      await expectCurrent(page, 1)
      await page.mouse.move(0, 0)
      await page.clock.runFor(INTERVAL_MS * 4)
      await expectCurrent(page, 1)
    })

    test('clicking a dot stops the cycle too', async ({page}) => {
      await loadWithClock(page, 0)

      await dots(page).nth(2).click()
      await expectCurrent(page, 2)
      await page.mouse.move(0, 0)
      await page.clock.runFor(INTERVAL_MS * 4)
      await expectCurrent(page, 2)
    })

    test('keyboard navigation stops the cycle, also after focus has left', async ({page}) => {
      await loadWithClock(page, 0)

      await page.keyboard.press('Tab')
      await nextBtn(page).focus()
      await page.keyboard.press('Enter')
      await expectCurrent(page, 1)
      await nextBtn(page).evaluate((element) => (element as HTMLElement).blur())
      await page.clock.runFor(INTERVAL_MS * 4)
      await expectCurrent(page, 1)
    })

    test('hovering with a mouse pauses; leaving resumes', async ({page}) => {
      await loadWithClock(page, 0)

      await page.clock.runFor(INTERVAL_MS)
      await expectCurrent(page, 1)

      await showcase(page).hover()
      await page.clock.runFor(INTERVAL_MS * 2)
      await expectCurrent(page, 1)

      await page.mouse.move(0, 0)
      await page.clock.runFor(INTERVAL_MS)
      await expectCurrent(page, 2)
    })

    test('hover only counts for mouse pointers, not touch or pen', async ({page}) => {
      await loadWithClock(page, 0)
      const region = showcase(page)

      await dispatchPointer(region, 'pointerenter', 'touch')
      await page.clock.runFor(INTERVAL_MS)
      await expectCurrent(page, 1)

      await dispatchPointer(region, 'pointerenter', 'pen')
      await page.clock.runFor(INTERVAL_MS)
      await expectCurrent(page, 2)

      await dispatchPointer(region, 'pointerenter', 'mouse')
      await page.clock.runFor(INTERVAL_MS * 2)
      await expectCurrent(page, 2)

      await dispatchPointer(region, 'pointerleave', 'mouse')
      await page.clock.runFor(INTERVAL_MS)
      await expectCurrent(page, 3)
    })

    test('keyboard focus inside the carousel pauses it until focus leaves (without stopping it)', async ({page}) => {
      await loadWithClock(page, 0)

      // Establish keyboard modality, so the focus is :focus-visible.
      await page.keyboard.press('Tab')
      await nextBtn(page).focus()
      await expect(nextBtn(page)).toBeFocused()
      await page.clock.runFor(INTERVAL_MS * 2)
      await expectCurrent(page, 0)

      await nextBtn(page).evaluate((element) => (element as HTMLElement).blur())
      await page.clock.runFor(INTERVAL_MS)
      await expectCurrent(page, 1)
    })
  })

  test.describe('reduced motion', () => {
    test('does not rotate on its own; the user navigates with the arrows and dots (or presses Play)', async ({page}) => {
      await page.emulateMedia({reducedMotion: 'reduce'})
      await loadWithClock(page, 0)

      // Nothing moves on its own, so the button offers Play; pressing it is the visitor's explicit opt-in.
      await expect(toggleBtn(page)).toHaveAttribute('aria-label', 'Play slideshow')
      await page.clock.runFor(INTERVAL_MS * 3)
      await expectCurrent(page, 0)

      await nextBtn(page).click()
      await expectCurrent(page, 1)
      await dots(page).nth(3).click()
      await expectCurrent(page, 3)
      // Slide changes are announced politely, since nothing moves on its own.
      await expect(page.getByTestId('featured-live-region')).toHaveAttribute('aria-live', 'polite')
    })

    test('pressing Play is an explicit opt-in: it rotates even with reduced motion', async ({page}) => {
      await page.emulateMedia({reducedMotion: 'reduce'})
      await loadWithClock(page, 0)

      await toggleBtn(page).click()
      await expect(toggleBtn(page)).toHaveAttribute('aria-label', 'Pause slideshow')
      await page.mouse.move(0, 0)
      await page.clock.runFor(INTERVAL_MS)
      await expectCurrent(page, 1)
    })

    test('reacts when the preference changes while the page is open', async ({page}) => {
      await loadWithClock(page, 0)

      await page.emulateMedia({reducedMotion: 'reduce'})
      await page.waitForTimeout(100) // real time: let the page process the media change
      await page.clock.runFor(INTERVAL_MS * 3)
      await expectCurrent(page, 0)

      await page.emulateMedia({reducedMotion: 'no-preference'})
      await page.waitForTimeout(100)
      await page.clock.runFor(INTERVAL_MS)
      await expectCurrent(page, 1)
    })
  })

  test.describe('entry count and visibility rules', () => {
    test('only active entries with a live photo are shown', async ({page}) => {
      await page.goto('/')
      await expect(dots(page)).toHaveCount(ACTIVE_COUNT)

      // Seeded but not shown: switched off, still processing, failed.
      const html = await page.content()
      expect(html).not.toContain('Nora Vale as a space pilot')
      expect(html).not.toContain('Ivo Marsh as a knight')
      expect(html).not.toContain('Pia Lund as a pirate')
    })

    test('slides follow sortOrder, not creation order', async ({page}) => {
      await seedFeatured(page, [
        makeEntry('late', {sortOrder: 9, altText: 'Late one', createdAt: '2026-01-01T00:00:00.000Z'}),
        makeEntry('mid', {sortOrder: 5, altText: 'Mid one', createdAt: '2026-02-01T00:00:00.000Z'}),
        makeEntry('early', {sortOrder: 1, altText: 'Early one', createdAt: '2026-03-01T00:00:00.000Z'}),
      ])
      await fixRandom(page, 0)
      await page.goto('/')

      await expect(showcase(page)).toBeVisible()
      await expect(photoOf(slides(page).nth(0))).toHaveAttribute('alt', 'Early one')
      await expect(photoOf(slides(page).nth(1))).toHaveAttribute('alt', 'Mid one')
    })

    test('only the current and the next slide are loaded; the next one moves along with the carousel', async ({page}) => {
      await seedFeatured(page, Array.from({length: 4}, (_, i) => makeEntry(`s${i}`, {sortOrder: i})))
      await fixRandom(page, 0)
      await page.goto('/')
      await expect(showcase(page)).toBeVisible()

      // Slide 0 is shown, slide 1 is preloaded (hidden, so the fade never lands on an empty frame), 2 and 3 wait.
      await expect(photoOf(slides(page).nth(0))).toHaveCount(1)
      await expect(photoOf(slides(page).nth(1))).toHaveCount(1)
      await expect(photoOf(slides(page).nth(2))).toHaveCount(0)
      await expect(photoOf(slides(page).nth(3))).toHaveCount(0)

      await nextBtn(page).click()
      await expectCurrent(page, 1)
      await expect(photoOf(slides(page).nth(2))).toHaveCount(1)
      await expect(photoOf(slides(page).nth(3))).toHaveCount(0)
    })

    test('a credit without a name or handle renders no orphan "Cosplayer" label', async ({page}) => {
      await seedFeatured(page, [makeEntry('nameless', {character: 'Nobody', cosplayer: {name: ''}})])
      await page.goto('/')

      await expect(caption(page)).toContainText('Nobody')
      await expect(page.getByTestId('featured-credit-cosplayer')).toHaveCount(0)
      await expect(caption(page).getByText('Cosplayer')).toHaveCount(0)
      await expect(caption(page).locator('dt')).toHaveCount(0)
    })

    test('at most 12 slides are shown', async ({page}) => {
      await seedFeatured(page, Array.from({length: 14}, (_, i) => makeEntry(`many-${i}`, {sortOrder: i})))
      await page.goto('/')

      await expect(showcase(page)).toBeVisible()
      await expect(dots(page)).toHaveCount(12)
      await expect(slides(page)).toHaveCount(12)
    })

    test('a single slide has no carousel semantics, no controls and does not cycle', async ({page}) => {
      await seedFeatured(page, [makeEntry('solo', {altText: 'The only photo', character: 'Solo'})])
      await page.clock.install()
      await page.goto('/')

      const region = showcase(page)
      await expect(region).toBeVisible()
      await expect(region).not.toHaveAttribute('aria-roledescription', /.*/)
      await expect(nextBtn(page)).toHaveCount(0)
      await expect(prevBtn(page)).toHaveCount(0)
      await expect(page.getByTestId('featured-dots')).toHaveCount(0)
      await expect(toggleBtn(page)).toHaveCount(0)
      await expect(dots(page)).toHaveCount(0)
      await expect(region.locator('[aria-live]')).toHaveCount(0)
      await expect(slides(page)).toHaveCount(1)
      await expect(slides(page).first()).not.toHaveAttribute('role', 'group')
      await expect(slides(page).first()).not.toHaveAttribute('aria-roledescription', /.*/)
      await expect(photoOf(slides(page).first())).toHaveAttribute('alt', 'The only photo')
      await expect(photoOf(slides(page).first())).toBeVisible()
      await expect(caption(page)).toContainText('Solo')

      await page.clock.runFor(INTERVAL_MS * 3)
      await expect(photoOf(slides(page).first())).toBeVisible()
    })

    test('a single slide on the signed-in dashboard also shows no controls', async ({page}) => {
      await seedFeatured(page, [makeEntry('solo', {altText: 'The only photo'})])
      await signInAsPersona(page, 'user')

      await expect(page.getByRole('heading', {level: 1, name: 'Welcome back!'})).toBeVisible()
      await expect(showcase(page)).toBeVisible()
      await expect(dots(page)).toHaveCount(0)
      await expect(nextBtn(page)).toHaveCount(0)
    })

    test('guest fallback frame (decorative, hidden from assistive tech) when no entry is active', async ({page}) => {
      await seedFeatured(page, [makeEntry('off', {active: false}), makeEntry('pending', {imageVersion: undefined, active: true})])
      await page.goto('/')

      await expect(page.getByRole('heading', {level: 1})).toContainText('Elevate Your')
      const fallback = page.getByTestId('featured-fallback')
      await expect(fallback).toBeVisible()
      await expect(fallback).toHaveAttribute('aria-hidden', 'true')
      await expect(page.getByRole('region', {name: 'Featured cosplay photos'})).toHaveCount(0)
      await expect(dots(page)).toHaveCount(0)
    })

    test('guest fallback frame when there are no entries at all', async ({page}) => {
      await seedFeatured(page, [])
      await page.goto('/')

      await expect(page.getByTestId('featured-fallback')).toBeVisible()
      await expect(page.getByRole('region', {name: 'Featured cosplay photos'})).toHaveCount(0)
    })

    test('signed-in users get no empty box when there is nothing to show', async ({page}) => {
      await seedFeatured(page, [])
      await signInAsPersona(page, 'user')

      await expect(page.getByRole('heading', {level: 1, name: 'Welcome back!'})).toBeVisible()
      await expect(page.getByRole('region', {name: 'Featured cosplay photos'})).toHaveCount(0)
      await expect(page.getByTestId('featured-fallback')).toHaveCount(0)
      await expect(page.locator('.dashboard-intro__showcase')).toHaveCount(0)
    })

    test('slides whose image fails to load are skipped', async ({page}) => {
      await routeFeaturedImages(page, {fail: true})
      await page.goto('/')

      // Every image answers 404, so every slide is retried once (after a short pause) and then dropped:
      // the guest fallback shows.
      await expect(page.getByTestId('featured-fallback')).toBeVisible({timeout: 15_000})
      await expect(page.getByRole('region', {name: 'Featured cosplay photos'})).toHaveCount(0)
    })
  })

  test.describe('touch targets', () => {
    test.describe('touch device', () => {
      test.use({hasTouch: true, isMobile: true, viewport: {width: 390, height: 844}})

      test('credit links and the post link are at least 44px', async ({page}) => {
        await fixRandom(page, 0)
        await page.goto('/')
        await expect(showcase(page)).toBeVisible()

        for (const target of [page.getByTestId('featured-link-cr'), page.getByTestId('featured-link-instagram')]) {
          const box = await target.boundingBox()
          expect(box!.width).toBeGreaterThanOrEqual(43.5)
          expect(box!.height).toBeGreaterThanOrEqual(43.5)
        }
      })
    })
  })

  test.describe('no layout shift while loading', () => {
    /**
     * Records the height of `selector` at every DOM mutation while the skeleton is on screen and once more
     * after the showcase replaced it (mutation callbacks run before the next paint, so no frame is missed).
     */
    async function recordHeights(page: Page, selector: string) {
      await page.addInitScript((target) => {
        const seen: {skeleton: number[]; showcase: number[]} = {skeleton: [], showcase: []}
        ;(window as unknown as {__seen: typeof seen}).__seen = seen
        new MutationObserver(() => {
          const element = document.querySelector<HTMLElement>(target)
          if (!element) return
          const skeleton = document.querySelector('[data-testid="featured-skeleton"]')
          const showcase = document.querySelector('[data-testid="featured-showcase"]')
          if (skeleton) seen.skeleton.push(Math.round(element.getBoundingClientRect().height))
          else if (showcase) seen.showcase.push(Math.round(element.getBoundingClientRect().height))
        }).observe(document, {childList: true, subtree: true})
      }, selector)
    }
    const seenHeights = (page: Page) =>
      page.evaluate(() => (window as unknown as {__seen: {skeleton: number[]; showcase: number[]}}).__seen)

    async function expectStable(page: Page) {
      const seen = await seenHeights(page)
      expect(seen.skeleton.length, 'the skeleton was on screen while loading').toBeGreaterThan(0)
      expect(seen.showcase.length).toBeGreaterThan(0)
      // The caption and controls are overlaid inside the frame, so the placeholder is exactly the frame's size.
      const placeholder = Math.max(...seen.skeleton)
      const loaded = seen.showcase[0]!
      expect(Math.abs(placeholder - loaded), `skeleton ${placeholder}px vs showcase ${loaded}px`).toBeLessThanOrEqual(16)
    }

    test('guest hero: the showcase column keeps its height when the photos arrive', async ({page}) => {
      await fixRandom(page, 0)
      await recordHeights(page, '.intro-banner-showcase')
      await page.goto('/')
      await expect(showcase(page)).toBeVisible()
      await expect(page.getByTestId('featured-skeleton')).toHaveCount(0)
      await expectStable(page)
    })

    test('signed-in dashboard: the showcase column keeps its height when the photos arrive', async ({page}) => {
      await fixRandom(page, 0)
      await recordHeights(page, '.dashboard-intro__showcase')
      await signInAsPersona(page, 'user')
      await expect(showcase(page)).toBeVisible()
      await expectStable(page)
    })
  })

  test.describe('the caption is a Vuetify overlay inside the photo frame', () => {
    for (const [name, viewport] of [
      ['375px', {width: 375, height: 812}],
      ['768px', {width: 768, height: 1024}],
      ['1280px', {width: 1280, height: 800}],
    ] as const) {
      test(`${name}: overlay at the bottom of the frame, arrows and dots visible, nothing overlaps`, async ({page}, testInfo) => {
        await seedFeatured(page, Array.from({length: 12}, (_, i) => makeEntry(`o${i}`, {
          sortOrder: i,
          event: 'A convention with a long name',
          year: 2025,
          cosplayer: {name: 'Cosplayer with a rather long name', instagram: 'long.handle'},
          photographer: {name: 'Photographer with a long name', instagram: 'photo.graph'},
          instagramPostUrl: 'https://www.instagram.com/p/AbC123/',
        })))
        await fixRandom(page, 0)
        await page.setViewportSize(viewport)
        await page.goto('/')
        await expect(showcase(page)).toBeVisible()
        await showcase(page).scrollIntoViewIfNeeded()
        await page.mouse.move(0, 0)

        // The v-overlay exists, is visible, is contained (rendered inside the photo window, not teleported away)...
        const photoWindow = page.getByTestId('featured-frame-window')
        const overlay = page.getByTestId('featured-overlay')
        await expect(overlay).toHaveCount(1)
        await expect(overlay).toBeVisible()
        await expect(overlay).toHaveClass(/v-overlay--contained/)
        await expect(photoWindow.getByTestId('featured-overlay')).toHaveCount(1)
        await expect(page.locator('.v-overlay-container').getByTestId('featured-overlay')).toHaveCount(0)
        await expect(overlay.locator('.v-overlay__scrim')).toHaveCount(0)
        await expect(page.locator('html')).not.toHaveClass(/v-overlay-scroll-blocked/)
        // ...and holds the whole caption: title, both credits with their links, and the post link.
        await expect(overlay.getByTestId('featured-caption')).toBeVisible()
        await expect(overlay.getByTestId('featured-credit-cosplayer')).toBeVisible()
        await expect(overlay.getByTestId('featured-credit-photographer')).toBeVisible()
        await expect(overlay.getByTestId('featured-link-instagram')).toHaveCount(2)
        await expect(overlay.getByTestId('featured-post-link')).toBeVisible()

        const windowBox = (await photoWindow.boundingBox())!
        const frameBox = (await page.getByTestId('featured-frame').boundingBox())!
        const captionBox = (await caption(page).boundingBox())!
        expectInside(captionBox, windowBox)
        // Anchored to the bottom edge of the photo, opaque, at most two lines.
        expect(captionBox.y + captionBox.height).toBeGreaterThanOrEqual(windowBox.y + windowBox.height - 3)
        expect(captionBox.height).toBeLessThanOrEqual(80)
        const background = await caption(page).evaluate((element) => getComputedStyle(element).backgroundColor)
        expect(background).not.toMatch(/rgba\(.*,\s*0(\.\d+)?\)/)
        // Nothing renders below the frame.
        const regionBox = (await showcase(page).boundingBox())!
        expect(regionBox.y + regionBox.height).toBeLessThanOrEqual(frameBox.y + frameBox.height + 1)

        // Vuetify's arrows and the dots chip sit inside the photo and never under the caption bar.
        const parts = {
          prev: (await prevBtn(page).boundingBox())!,
          next: (await nextBtn(page).boundingBox())!,
          band: (await page.getByTestId('featured-dots').boundingBox())!,
        }
        for (const box of Object.values(parts)) expectInside(box, windowBox)
        for (const box of Object.values(parts)) expect(overlaps(box, captionBox)).toBe(false)
        expect(overlaps(parts.prev, parts.band)).toBe(false)
        expect(overlaps(parts.next, parts.band)).toBe(false)
        // The caption's credit links stay inside the bar (not clipped away).
        for (const link of await caption(page).getByRole('link').all()) expectInside((await link.boundingBox())!, captionBox)

        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
        expect(overflow).toBeLessThanOrEqual(0)

        await page.waitForTimeout(1200) // let the hero's fade-in finish before the picture is taken
        await showcase(page).screenshot({path: testInfo.outputPath(`featured-overlay-${name}.png`)})
      })
    }
  })

  test.describe('mobile viewport', () => {
    test.use({viewport: {width: 375, height: 812}})

    test('guest: carousel fits the screen without horizontal scrolling', async ({page}) => {
      await page.goto('/')

      await expect(showcase(page)).toBeVisible()
      await expect(nextBtn(page)).toBeVisible()
      await expect(dots(page).first()).toBeVisible()
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow).toBeLessThanOrEqual(0)
      const box = await showcase(page).boundingBox()
      expect(box!.x).toBeGreaterThanOrEqual(0)
      expect(box!.x + box!.width).toBeLessThanOrEqual(375)
    })

    test('signed-in user: dashboard intro stacks the carousel under the greeting', async ({page}) => {
      await signInAsPersona(page, 'user')

      await expect(page.getByRole('heading', {level: 1, name: 'Welcome back!'})).toBeVisible()
      await expect(showcase(page)).toBeVisible()
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow).toBeLessThanOrEqual(0)
    })
  })
})
