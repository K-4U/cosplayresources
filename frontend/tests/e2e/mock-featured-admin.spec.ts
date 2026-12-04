import type {Locator, Page} from '@playwright/test'
import {expect, test} from './fixtures/mock-mode'
import {
  fixRandom,
  makeEntry,
  mockFeaturedRecords,
  notAnImageUpload,
  seedFeatured,
  simulateFailed,
  simulateProcessed,
  tooNarrowUpload,
  validUpload,
} from './helpers/featured'
import {signInAsPersona, type Persona} from './helpers/personas'

// Seeded entries (src/testing/e2e-mock/state.ts), by their display name in the list.
// On the home page: sakura (Sailor Mercury), kai (Geralt), mira (FACTS: no character -> cosplayer name), theo (Gandalf).
// Not shown: hidden (Space Pilot, ready but off), processing (Knight), failed (Pirate, too small).
const SAKURA = 'featured-sakura'
const KAI = 'featured-kai'
const MIRA = 'featured-mira'
const THEO = 'featured-theo'
const HIDDEN = 'featured-hidden'
const PROCESSING = 'featured-processing'
const FAILED = 'featured-failed'

const row = (page: Page, id: string) => page.getByTestId(`featured-row-${id}`)
const liveRegion = (page: Page) => page.getByTestId('featured-live-region')
const form = (page: Page) => page.getByTestId('featured-form')
const onHomeSection = (page: Page) => page.getByTestId('featured-on-home-section')
const notShownSection = (page: Page) => page.getByTestId('featured-not-shown-section')

/**
 * Vuetify moves focus into a dialog only once its open transition ends, and the dialogs' Escape handling
 * listens inside the dialog -- an Escape pressed any earlier goes nowhere. Wait for focus, then press it.
 */
const pressEscapeInDialog = async (page: Page) => {
  await expect.poll(() => page.evaluate(() => Boolean(document.activeElement?.closest('.v-overlay__content')))).toBe(true)
  await page.keyboard.press('Escape')
}

/** Ids of the rows in a list section, top to bottom. */
const rowIds = (section: Locator) =>
  section.locator('[data-testid^="featured-row-"]').evaluateAll((items) =>
    items.map((item) => item.getAttribute('data-testid')!.replace('featured-row-', '')),
  )

// `.first()`: during a route transition the old and the new page (both with breadcrumbs) are in the DOM.
const crumb = (page: Page, name: string) => page.locator('.v-breadcrumbs').getByRole('link', {name, exact: true}).first()

const switchOf = (page: Page, name: string) => page.getByRole('switch', {name: `Show '${name}' on home page`})

/** Client-side navigation (no reload), so mock flags set earlier stay in place. */
async function gotoInApp(page: Page, path: string) {
  await page.evaluate((target) => {
    window.history.pushState({}, '', target)
    window.dispatchEvent(new PopStateEvent('popstate', {state: window.history.state}))
  }, path)
}

async function openList(page: Page, persona: Persona) {
  await signInAsPersona(page, persona)
  await page.goto('/admin/featured')
  await expect(page.getByRole('heading', {level: 1, name: 'Featured Cosplay'})).toBeVisible()
}

/** Fills the always-required fields of a new entry; the cosplayer is a non-member. */
async function fillMinimalEntry(page: Page, {alt = 'A cosplayer posing in front of a banner', name = 'Zed Quinn'} = {}) {
  await page.getByRole('textbox', {name: 'Photo description (alt text)'}).fill(alt)
  await page.getByTestId('featured-cosplayer-credit').getByRole('radio', {name: 'Not a member'}).check()
  await page.getByTestId('featured-cosplayer-credit').getByRole('textbox', {name: 'Name'}).fill(name)
}

for (const persona of ['admin', 'moderator'] as const) {
  test.describe(`mock-mode featured admin as ${persona}`, () => {
    test.describe('list', () => {
      test('shows the two sections with counts and the right entries in each', async ({page}) => {
        await openList(page, persona)

        await expect(page.getByRole('heading', {level: 1})).toHaveCount(1)
        await expect(page.getByRole('heading', {level: 2, name: 'On the home page (4 of 12)'})).toBeVisible()
        await expect(page.getByRole('heading', {level: 2, name: 'Not shown (3)'})).toBeVisible()
        await expect(page.getByText('Order sets the sequence; the carousel starts on a random photo.')).toBeVisible()
        await expect(page.getByRole('link', {name: 'Add featured photo'})).toBeVisible()

        expect(await rowIds(onHomeSection(page))).toEqual([SAKURA, KAI, MIRA, THEO])
        expect(await rowIds(notShownSection(page))).toEqual([FAILED, PROCESSING, HIDDEN]) // newest first
      })

      test('rows show names, credits and why each entry is (not) visible', async ({page}) => {
        await openList(page, persona)

        const sakura = row(page, SAKURA)
        await expect(sakura).toContainText('Sailor Mercury')
        await expect(sakura).toContainText('Cosplayer: Sakura')
        await expect(sakura).toContainText('Shown, position 1 of 4')

        await expect(row(page, KAI)).toContainText('Cosplayer: Kai Draven · Photo: Lena Lens')
        await expect(row(page, KAI)).toContainText('Shown, position 2 of 4')
        // No character: the cosplayer's name labels the row.
        await expect(row(page, MIRA)).toContainText('Mira Voss')
        await expect(row(page, THEO)).toContainText('Shown, position 4 of 4')

        await expect(row(page, HIDDEN)).toContainText('Hidden: switched off')
        await expect(row(page, PROCESSING)).toContainText('Hidden: photo still processing')
        await expect(row(page, FAILED)).toContainText('Hidden: processing failed: the photo is too small')

        // Ready entries have a thumbnail, the others a "No photo yet" placeholder.
        await expect(sakura.locator('.v-img')).toBeVisible()
        await expect(row(page, PROCESSING)).toContainText('No photo yet')
        await expect(row(page, FAILED)).toContainText('No photo yet')
      })

      test('every row has named controls: switch, move up/down (on the home page), edit and delete', async ({page}) => {
        await openList(page, persona)

        const kai = row(page, KAI)
        await expect(kai.getByRole('switch', {name: "Show 'Geralt' on home page"})).toBeChecked()
        await expect(kai.getByRole('button', {name: 'Move Geralt up'})).toBeEnabled()
        await expect(kai.getByRole('button', {name: 'Move Geralt down'})).toBeEnabled()
        await expect(kai.getByRole('link', {name: 'Edit Geralt'})).toHaveAttribute('href', `/admin/featured/${KAI}`)
        await expect(kai.getByRole('button', {name: 'Delete Geralt'})).toBeVisible()

        // First and last entry cannot move past the ends.
        await expect(row(page, SAKURA).getByRole('button', {name: 'Move Sailor Mercury up'})).toBeDisabled()
        await expect(row(page, THEO).getByRole('button', {name: 'Move Gandalf down'})).toBeDisabled()

        // Entries that are not shown cannot be reordered.
        const hidden = row(page, HIDDEN)
        await expect(hidden.getByRole('switch', {name: "Show 'Space Pilot' on home page"})).not.toBeChecked()
        await expect(hidden.getByRole('button', {name: /^Move /})).toHaveCount(0)
        await expect(hidden.getByRole('link', {name: 'Edit Space Pilot'})).toBeVisible()
        await expect(hidden.getByRole('button', {name: 'Delete Space Pilot'})).toBeVisible()
      })

      test('shows an empty state with an action when there are no entries', async ({page}) => {
        await seedFeatured(page, [])
        await openList(page, persona)

        await expect(page.getByText('No featured photos yet')).toBeVisible()
        await page.getByRole('link', {name: 'Add the first featured photo'}).click()
        await expect(page).toHaveURL('/admin/featured/add')
      })

      test('breadcrumbs lead back to the admin hub', async ({page}) => {
        await openList(page, persona)

        await crumb(page, 'Admin').click()
        await expect(page).toHaveURL('/admin')
        await expect(page.locator('a.v-card[href="/admin/featured"]')).toBeVisible()
      })
    })

    test.describe('visibility switch and the 12-photo cap', () => {
      test('switching an entry on moves it to the end of the home page list', async ({page}) => {
        await openList(page, persona)

        await switchOf(page, 'Space Pilot').click()

        await expect(page.getByRole('heading', {level: 2, name: 'On the home page (5 of 12)'})).toBeVisible()
        await expect(page.getByRole('heading', {level: 2, name: 'Not shown (2)'})).toBeVisible()
        expect(await rowIds(onHomeSection(page))).toEqual([SAKURA, KAI, MIRA, THEO, HIDDEN])
        await expect(row(page, HIDDEN)).toContainText('Shown, position 5 of 5')
        await expect(liveRegion(page)).toHaveText('Shown, position 5 of 5')
        await expect(switchOf(page, 'Space Pilot')).toBeFocused()

        const record = (await mockFeaturedRecords(page)).find((entry) => entry.id === HIDDEN)!
        expect(record.active).toBe(true)
        expect(record.sortOrder).toBe(7)
      })

      test('switching an entry off moves it to "Not shown"', async ({page}) => {
        await openList(page, persona)

        await switchOf(page, 'Sailor Mercury').click()

        await expect(page.getByRole('heading', {level: 2, name: 'On the home page (3 of 12)'})).toBeVisible()
        await expect(page.getByRole('heading', {level: 2, name: 'Not shown (4)'})).toBeVisible()
        await expect(row(page, SAKURA)).toContainText('Hidden: switched off')
        await expect(row(page, KAI)).toContainText('Shown, position 1 of 3')
        await expect(liveRegion(page)).toHaveText('Hidden: switched off')
        expect((await mockFeaturedRecords(page)).find((entry) => entry.id === SAKURA)!.active).toBe(false)
      })

      test('entries without a finished photo cannot be switched on and explain why', async ({page}) => {
        await openList(page, persona)

        for (const [id, name, reason] of [
          [PROCESSING, 'Knight', 'Cannot be shown: Processing'],
          [FAILED, 'Pirate', 'Cannot be shown: the photo is too small'],
        ] as const) {
          const toggle = switchOf(page, name)
          // aria-disabled instead of disabled: the switch stays focusable and its reason is announced.
          await expect(toggle).toHaveAttribute('aria-disabled', 'true')
          await expect(toggle).toHaveJSProperty('disabled', false)
          await expect(row(page, id)).toContainText(reason)
          await toggle.click({force: true})
          await expect(toggle).not.toBeChecked()
          expect((await mockFeaturedRecords(page)).find((entry) => entry.id === id)!.active).toBe(false)
        }
        await expect(page.getByRole('heading', {level: 2, name: 'On the home page (4 of 12)'})).toBeVisible()
      })

      test('at 12 photos nothing else can be switched on until one is switched off', async ({page}) => {
        await seedFeatured(page, [
          ...Array.from({length: 12}, (_, i) =>
            makeEntry(`on-${i}`, {sortOrder: i, character: `On ${i}`, cosplayer: {name: `Cosplayer on ${i}`}})),
          makeEntry('extra', {active: false, sortOrder: 12, character: 'Extra', cosplayer: {name: 'Cosplayer extra'}}),
        ])
        await openList(page, persona)

        await expect(page.getByRole('heading', {level: 2, name: 'On the home page (12 of 12)'})).toBeVisible()
        const extra = switchOf(page, 'Extra')
        await expect(extra).toHaveAttribute('aria-disabled', 'true')
        await expect(row(page, 'extra')).toContainText('The home page shows at most 12 photos. Switch another one off first.')
        await expect(row(page, 'on-0').getByRole('switch')).not.toHaveAttribute('aria-disabled', 'true')

        await extra.click({force: true})
        await expect(extra).not.toBeChecked()
        await expect(page.getByRole('heading', {level: 2, name: 'On the home page (12 of 12)'})).toBeVisible()

        await switchOf(page, 'On 3').click()
        await expect(page.getByRole('heading', {level: 2, name: 'On the home page (11 of 12)'})).toBeVisible()
        await expect(extra).not.toHaveAttribute('aria-disabled', 'true')

        await extra.click()
        await expect(page.getByRole('heading', {level: 2, name: 'On the home page (12 of 12)'})).toBeVisible()
        await expect(row(page, 'extra')).toContainText('Shown, position 12 of 12')
      })
    })

    test.describe('reordering', () => {
      test('move buttons reorder, announce the new position, keep focus and persist', async ({page}) => {
        await openList(page, persona)

        await row(page, SAKURA).getByRole('button', {name: 'Move Sailor Mercury down'}).click()

        expect(await rowIds(onHomeSection(page))).toEqual([KAI, SAKURA, MIRA, THEO])
        await expect(liveRegion(page)).toHaveText('Moved to position 2 of 4')
        await expect(row(page, SAKURA)).toContainText('Shown, position 2 of 4')
        await expect(row(page, KAI)).toContainText('Shown, position 1 of 4')
        // Focus follows the moved row, on the same button.
        await expect(row(page, SAKURA).getByRole('button', {name: 'Move Sailor Mercury down'})).toBeFocused()

        await row(page, THEO).getByRole('button', {name: 'Move Gandalf up'}).click()
        expect(await rowIds(onHomeSection(page))).toEqual([KAI, SAKURA, THEO, MIRA])
        await expect(liveRegion(page)).toHaveText('Moved to position 3 of 4')

        // Writes are debounced; the order ends up in the data layer.
        await expect
          .poll(async () => {
            const records = await mockFeaturedRecords(page)
            return ['featured-kai', 'featured-sakura', 'featured-theo', 'featured-mira'].map(
              (id) => records.find((entry) => entry.id === id)!.sortOrder,
            )
          })
          .toEqual([0, 1, 2, 3])
      })

      test('reaching the end disables the button and moves focus to the opposite one', async ({page}) => {
        await openList(page, persona)

        await row(page, KAI).getByRole('button', {name: 'Move Geralt up'}).click()
        expect(await rowIds(onHomeSection(page))).toEqual([KAI, SAKURA, MIRA, THEO])
        await expect(row(page, KAI).getByRole('button', {name: 'Move Geralt up'})).toBeDisabled()
        await expect(row(page, KAI).getByRole('button', {name: 'Move Geralt down'})).toBeFocused()
      })

      test('the new order is saved and shown on the home page', async ({page}) => {
        await fixRandom(page, 0)
        await openList(page, persona)

        await row(page, KAI).getByRole('button', {name: 'Move Geralt up'}).click()
        await expect
          .poll(async () => (await mockFeaturedRecords(page)).find((entry) => entry.id === KAI)!.sortOrder)
          .toBe(0)

        // Client-side navigation keeps the in-memory mock data.
        await crumb(page, 'Home').click()
        await expect(page).toHaveURL('/')
        await expect(page.getByTestId('featured-showcase')).toBeVisible()
        await expect(page.getByTestId('featured-caption')).toContainText('Geralt')
        await expect(page.getByRole('button', {name: /^Carousel slide \d+ of \d+$/}).nth(0)).toHaveClass(/v-btn--active/)
      })
    })

    test.describe('add', () => {
      test('the list links to the add page with its own heading and breadcrumbs', async ({page}) => {
        await openList(page, persona)

        await page.getByRole('link', {name: 'Add featured photo'}).click()
        await expect(page).toHaveURL('/admin/featured/add')
        await expect(page.getByRole('heading', {level: 1})).toHaveCount(1)
        await expect(page.getByRole('heading', {level: 1, name: 'Add featured photo'})).toBeVisible()
        await expect(form(page)).toBeVisible()
        await expect(page.getByRole('button', {name: 'Save'})).toBeVisible()
        for (const name of ['Photo', 'Details', 'Credits', 'Visibility']) {
          await expect(page.getByRole('heading', {level: 2, name, exact: true})).toBeVisible()
        }
      })

      test('submitting an empty form lists the errors in a focused summary and at the fields', async ({page}) => {
        await signInAsPersona(page, persona)
        await page.goto('/admin/featured/add')

        await page.getByRole('button', {name: 'Save'}).click()

        const summary = page.getByRole('alert').filter({hasText: 'Fix these 3 errors before saving'})
        await expect(summary).toBeVisible()
        await expect(summary).toBeFocused()
        await expect(summary.getByRole('link', {name: 'Choose a photo.'})).toBeVisible()
        await expect(summary.getByRole('link', {name: 'Describe the photo.'})).toBeVisible()
        await expect(summary.getByRole('link', {name: 'Choose a member, or switch to Not a member.'})).toBeVisible()
        // Nothing was created.
        expect(await mockFeaturedRecords(page)).toHaveLength(7)

        // Messages also sit at their fields; the summary links move focus there.
        await summary.getByRole('link', {name: 'Describe the photo.'}).click()
        await expect(page.getByRole('textbox', {name: 'Photo description (alt text)'})).toBeFocused()
        await expect(form(page).getByText('Describe the photo.')).toHaveCount(2) // summary + field
      })

      test('the summary updates while the errors are fixed', async ({page}) => {
        await signInAsPersona(page, persona)
        await page.goto('/admin/featured/add')
        await page.getByRole('button', {name: 'Save'}).click()
        await expect(page.getByRole('alert').filter({hasText: 'Fix these 3 errors before saving'})).toBeVisible()

        await page.getByRole('textbox', {name: 'Photo description (alt text)'}).fill('Alt text')
        await expect(page.getByRole('alert').filter({hasText: 'Fix these 2 errors before saving'})).toBeVisible()
        await page.getByTestId('featured-cosplayer-credit').getByRole('radio', {name: 'Not a member'}).check()
        await page.getByTestId('featured-cosplayer-credit').getByRole('textbox', {name: 'Name'}).fill('Someone')
        await page.locator('#featured-photo').setInputFiles(validUpload())
        await expect(page.getByRole('alert').filter({hasText: /Fix (this|these)/})).toHaveCount(0)
      })

      test('validates year, Instagram post link, handles and free-text names', async ({page}) => {
        await signInAsPersona(page, persona)
        await page.goto('/admin/featured/add')

        await page.locator('#featured-year').fill('1800')
        await page.locator('#featured-instagram-post-url').fill('https://example.com/not-instagram')
        const cosplayer = page.getByTestId('featured-cosplayer-credit')
        await cosplayer.getByRole('radio', {name: 'Not a member'}).check()
        await cosplayer.getByRole('textbox', {name: 'Instagram handle'}).fill('not a handle!')
        const photographer = page.getByTestId('featured-photographer-credit')
        await photographer.getByRole('radio', {name: 'Not a member'}).check()
        await photographer.getByRole('textbox', {name: 'Instagram handle'}).fill('lens.person')
        await page.locator('#featured-photo').setInputFiles(validUpload())
        await page.getByRole('button', {name: 'Save'}).click()

        const summary = page.getByRole('alert').filter({hasText: /Fix these \d errors before saving/})
        await expect(summary.getByRole('link', {name: 'Describe the photo.'})).toBeVisible()
        await expect(summary.getByRole('link', {name: 'Enter a valid year, for example 2026.'})).toBeVisible()
        await expect(summary.getByRole('link', {name: /Enter an Instagram post link like/})).toBeVisible()
        await expect(summary.getByRole('link', {name: 'Enter a name.'})).toHaveCount(2) // cosplayer + photographer with a handle only
        await expect(summary.getByRole('link', {name: /Enter a valid Instagram handle/})).toBeVisible()

        // Fixing the year and post link removes only those errors.
        await page.locator('#featured-year').fill('2025')
        await page.locator('#featured-instagram-post-url').fill('https://www.instagram.com/reel/Xy_12/?igsh=abc')
        await expect(summary.getByRole('link', {name: 'Enter a valid year, for example 2026.'})).toHaveCount(0)
        await expect(summary.getByRole('link', {name: /Enter an Instagram post link like/})).toHaveCount(0)
        await expect(summary.getByRole('link', {name: 'Describe the photo.'})).toBeVisible()
      })

      test('rejects files that are not images or too narrow and announces why', async ({page}) => {
        await signInAsPersona(page, persona)
        await page.goto('/admin/featured/add')
        const photoInput = page.locator('#featured-photo')

        await photoInput.setInputFiles(notAnImageUpload())
        await expect(page.getByRole('alert').filter({hasText: 'This file type is not supported. Use a JPEG, PNG or WebP image.'})).toBeVisible()
        await expect(page.getByAltText('Preview of the selected photo')).toHaveCount(0)

        await photoInput.setInputFiles(tooNarrowUpload())
        await expect(page.getByRole('alert').filter({hasText: 'This photo is too small. It must be at least 1200 px wide.'})).toBeVisible()
        await expect(page.getByAltText('Preview of the selected photo')).toHaveCount(0)

        await photoInput.setInputFiles(validUpload())
        await expect(page.getByAltText('Preview of the selected photo')).toBeVisible()
        await expect(page.getByRole('alert').filter({hasText: /too small|not supported/})).toHaveCount(0)
      })

      test('the photo field explains requirements and the privacy of metadata', async ({page}) => {
        await signInAsPersona(page, persona)
        await page.goto('/admin/featured/add')

        await expect(page.getByText('JPEG, PNG or WebP, up to 15 MB and at least 1200 px wide.')).toBeVisible()
        await expect(page.getByText('Photo metadata, including location if present, is kept in public copies.')).toBeVisible()
        await expect(page.locator('#featured-photo')).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp')
      })

      test('member search needs 2 characters, lists matches and shows the member with their Instagram', async ({page}) => {
        await signInAsPersona(page, persona)
        await page.goto('/admin/featured/add')

        const credit = page.getByTestId('featured-cosplayer-credit')
        const search = credit.getByRole('combobox', {name: 'Search members'})
        await expect(credit.getByText('Type at least 2 characters to search by name or username.')).toBeVisible()

        await search.click()
        await search.fill('s')
        await expect(page.getByRole('option')).toHaveCount(0)

        await search.fill('zzzz')
        // Shown in the menu and repeated in the polite status line (screen reader only).
        await expect(page.locator('.v-overlay-container').getByText('No members found')).toBeVisible()
        await expect(credit.getByTestId('featured-member-status')).toHaveText('No members found')

        // `contains` is case sensitive in the real backend: typed, lower-case and capitalised variants are searched.
        await search.fill('SAK')
        await search.fill('sak')
        await page.getByRole('option', {name: /Sakura/}).click()

        await expect(credit.getByText('Shown as Sakura')).toBeVisible()
        await expect(credit.getByText('From profile: instagram.com/sakura_cos')).toBeVisible()
        await expect(credit.getByRole('textbox', {name: 'Instagram handle'})).toBeVisible()
      })

      test('creates a member-credited entry with photographer, links and uploads the original', async ({page}) => {
        await signInAsPersona(page, persona)
        await page.goto('/admin/featured/add')

        await page.getByRole('textbox', {name: 'Photo description (alt text)'}).fill('Sakura as a sailor guardian')
        await page.getByRole('textbox', {name: 'Character'}).fill('Sailor Venus')
        await page.getByRole('textbox', {name: 'Event'}).fill('Anime Days')
        await page.locator('#featured-year').fill('2026')
        await page.locator('#featured-instagram-post-url').fill('instagram.com/p/XyZ789/?utm=1')

        const cosplayer = page.getByTestId('featured-cosplayer-credit')
        await cosplayer.getByRole('combobox', {name: 'Search members'}).fill('Sak')
        await page.getByRole('option', {name: /Sakura/}).click()
        await expect(cosplayer.getByText('Shown as Sakura')).toBeVisible()

        const photographer = page.getByTestId('featured-photographer-credit')
        await photographer.getByRole('radio', {name: 'Not a member'}).check()
        await photographer.getByRole('textbox', {name: 'Name'}).fill('Pho Tog')
        await photographer.getByRole('textbox', {name: 'Instagram handle'}).fill('@pho.tog')

        await page.locator('#featured-photo').setInputFiles(validUpload())
        await expect(page.getByAltText('Preview of the selected photo')).toBeVisible()
        await page.getByRole('button', {name: 'Save'}).click()

        // The entry exists with its photo processing; the add page continues on the edit page.
        await expect(page.getByText('Featured photo added')).toBeVisible()
        await expect(page).toHaveURL(/\/admin\/featured\/featuredcosplay-\d+$/)
        await expect(page.getByRole('heading', {level: 1, name: 'Edit featured photo'})).toBeVisible()
        await expect(page.getByText('Processing the photo. You can leave this page; it keeps going.')).toBeVisible()

        const id = page.url().split('/').pop()!
        const record = (await mockFeaturedRecords(page)).find((entry) => entry.id === id)!
        expect(record).toMatchObject({
          altText: 'Sakura as a sailor guardian',
          character: 'Sailor Venus',
          event: 'Anime Days',
          year: 2026,
          instagramPostUrl: 'https://www.instagram.com/p/XyZ789/',
          active: false,
          sortOrder: 7,
          cosplayer: {userId: 'mock-user-featured-member', name: 'Sakura'},
          photographer: {userId: null, name: 'Pho Tog', instagram: 'pho.tog'},
        })
        expect(record.imageVersion).toBeUndefined()
        expect(record.pendingUpload).toMatchObject({state: 'processing'})

        // The original went to the originals prefix under the pending version.
        const uploads = await page.evaluate(() => window.__E2E_MOCK__!.getState().uploads)
        expect(uploads).toHaveLength(1)
        expect(uploads[0]).toMatchObject({contentType: 'image/png'})
        expect(uploads[0]!.path).toBe(record.pendingUpload.key)
        expect(uploads[0]!.path).toMatch(new RegExp(`^featured/originals/${id}/[0-9a-f-]{36}\\.png$`))
      })

      test('a new photo goes processing -> ready and can then be switched on', async ({page}) => {
        await signInAsPersona(page, persona)
        await page.goto('/admin/featured/add')
        await fillMinimalEntry(page)
        await page.locator('#featured-photo').setInputFiles(validUpload())
        await page.getByRole('button', {name: 'Save'}).click()
        await expect(page.getByRole('heading', {level: 1, name: 'Edit featured photo'})).toBeVisible()
        // After adding, focus lands on the new page's heading (not on <body>).
        await expect(page.getByRole('heading', {level: 1, name: 'Edit featured photo'})).toBeFocused()
        await expect(form(page)).toHaveCount(1) // the add page has left the DOM
        await expect(page.getByText('Processing the photo.')).toBeVisible()
        const id = page.url().split('/').pop()!

        // Until the photo is ready the entry cannot be shown.
        const active = page.getByRole('switch', {name: 'Show on home page'})
        await expect(active).toHaveAttribute('aria-disabled', 'true')
        await expect(page.getByText('Only photos that have finished processing can be shown.')).toBeVisible()
        await active.click({force: true})
        await expect(active).not.toBeChecked()

        // The resize Lambda writes the record directly; the page notices by polling.
        await simulateProcessed(page, id)
        await expect(page.getByText('Ready. Switch it on to show it on the home page.', {exact: true})).toBeVisible({timeout: 15_000})
        await expect(page.getByText('Current photo', {exact: true})).toBeVisible()
        await expect(active).not.toHaveAttribute('aria-disabled', 'true')

        await active.click()
        await expect(active).toBeChecked()
        await page.getByRole('button', {name: 'Save'}).click()

        await expect(page).toHaveURL('/admin/featured')
        await expect(page.getByText('Featured photo saved')).toBeVisible()
        await expect(row(page, id)).toContainText('Shown, position 5 of 5')
        await expect(page.getByRole('heading', {level: 2, name: 'On the home page (5 of 12)'})).toBeVisible()
      })

      test('a failed upload keeps the form and offers a retry', async ({page}) => {
        await signInAsPersona(page, persona)
        await page.goto('/admin/featured/add')
        await fillMinimalEntry(page, {alt: 'Retry me'})
        await page.locator('#featured-photo').setInputFiles(validUpload())
        await page.evaluate(() => window.__E2E_MOCK__!.setFlags({forceUploadFailure: true}))

        await page.getByRole('button', {name: 'Save'}).click()

        const failure = page.getByRole('alert').filter({hasText: 'The upload failed. Your changes are kept, so you can try again.'})
        await expect(failure).toBeVisible()
        await expect(page.getByText(/Photo upload failed/)).toBeVisible()
        await expect(page).toHaveURL('/admin/featured/add')
        await expect(page.getByRole('textbox', {name: 'Photo description (alt text)'})).toHaveValue('Retry me')
        await expect(page.getByAltText('Preview of the selected photo')).toBeVisible()
        // The entry was created before the upload and its pending upload is marked failed.
        const created = (await mockFeaturedRecords(page)).filter((entry) => entry.altText === 'Retry me')
        expect(created).toHaveLength(1)
        expect(created[0]!.pendingUpload).toMatchObject({state: 'failed', reason: 'error'})

        await page.evaluate(() => window.__E2E_MOCK__!.setFlags({forceUploadFailure: false}))
        await failure.getByRole('button', {name: 'Retry upload'}).click()

        await expect(page).toHaveURL(/\/admin\/featured\/featuredcosplay-\d+$/)
        const after = (await mockFeaturedRecords(page)).filter((entry) => entry.altText === 'Retry me')
        expect(after).toHaveLength(1) // retried on the same entry, no duplicate
        expect(after[0]!.pendingUpload).toMatchObject({state: 'processing'})
      })
    })

    test.describe('edit', () => {
      test('opens a ready entry with its values, current photo and status', async ({page}) => {
        await openList(page, persona)
        await row(page, SAKURA).getByRole('link', {name: 'Edit Sailor Mercury'}).click()

        await expect(page).toHaveURL(`/admin/featured/${SAKURA}`)
        await expect(page.getByRole('heading', {level: 1})).toHaveCount(1)
        await expect(page.getByRole('heading', {level: 1, name: 'Edit featured photo'})).toBeVisible()
        await expect(page.getByRole('textbox', {name: 'Photo description (alt text)'})).toHaveValue('Sakura cosplaying Sailor Mercury on a bridge')
        await expect(page.getByRole('textbox', {name: 'Character'})).toHaveValue('Sailor Mercury')
        await expect(page.getByRole('textbox', {name: 'Event'})).toHaveValue('Comic Con')
        await expect(page.locator('#featured-year')).toHaveValue('2025')
        await expect(page.getByTestId('featured-cosplayer-credit').getByRole('radio', {name: 'Member', exact: true})).toBeChecked()
        await expect(page.getByTestId('featured-cosplayer-credit').getByText('Shown as Sakura')).toBeVisible()
        await expect(page.getByText('Current photo', {exact: true})).toBeVisible()
        // No bare "Ready" on a plain page load: the current photo already shows it (it only appears after processing finishes).
        await expect(page.getByText('Ready', {exact: true})).toHaveCount(0)
        await expect(page.getByRole('switch', {name: 'Show on home page'})).toBeChecked()
        await expect(page.getByText('The current photo stays on the home page until the new one is ready.')).toBeVisible()
      })

      test('shows a free-text credit with photographer and the post link', async ({page}) => {
        await signInAsPersona(page, persona)
        await page.goto(`/admin/featured/${KAI}`)

        const cosplayer = page.getByTestId('featured-cosplayer-credit')
        await expect(cosplayer.getByRole('radio', {name: 'Not a member'})).toBeChecked()
        await expect(cosplayer.getByRole('textbox', {name: 'Name'})).toHaveValue('Kai Draven')
        await expect(cosplayer.getByRole('textbox', {name: 'Instagram handle'})).toHaveValue('kai.draven')
        const photographer = page.getByTestId('featured-photographer-credit')
        await expect(photographer.getByRole('textbox', {name: 'Name'})).toHaveValue('Lena Lens')
        await expect(page.locator('#featured-instagram-post-url')).toHaveValue('https://www.instagram.com/p/AbC123/')
      })

      test('saving changes updates the entry and returns to the list', async ({page}) => {
        await openList(page, persona)
        await row(page, KAI).getByRole('link', {name: 'Edit Geralt'}).click()
        await expect(page.getByRole('textbox', {name: 'Character'})).toHaveValue('Geralt')

        await page.getByRole('textbox', {name: 'Character'}).fill('Geralt of Rivia')
        await page.getByRole('textbox', {name: 'Photo description (alt text)'}).fill('Kai as the witcher')
        await page.getByTestId('featured-photographer-credit').getByRole('button', {name: 'Remove photographer'}).click()
        await page.getByRole('button', {name: 'Save'}).click()

        await expect(page).toHaveURL('/admin/featured')
        await expect(page.getByText('Featured photo saved')).toBeVisible()
        await expect(row(page, KAI)).toContainText('Geralt of Rivia')
        await expect(row(page, KAI)).toContainText('Cosplayer: Kai Draven')
        await expect(row(page, KAI)).not.toContainText('Photo: Lena Lens')
        const record = (await mockFeaturedRecords(page)).find((entry) => entry.id === KAI)!
        expect(record).toMatchObject({character: 'Geralt of Rivia', altText: 'Kai as the witcher', photographer: null})
        // Saving details never touches the photo, order or visibility.
        expect(record).toMatchObject({imageVersion: 'v1', sortOrder: 1, active: true})
        expect(record.pendingUpload).toBeUndefined()
      })

      test('can switch visibility from the form', async ({page}) => {
        await signInAsPersona(page, persona)
        await page.goto(`/admin/featured/${HIDDEN}`)

        const active = page.getByRole('switch', {name: 'Show on home page'})
        await expect(active).not.toBeChecked()
        await expect(active).not.toHaveAttribute('aria-disabled', 'true')
        await active.click()
        await page.getByRole('button', {name: 'Save'}).click()

        await expect(page).toHaveURL('/admin/featured')
        await expect(row(page, HIDDEN)).toContainText('Shown, position 5 of 5')
      })

      test('replacing the photo keeps the old one live until the new one is ready', async ({page}) => {
        await fixRandom(page, 0)
        await openList(page, persona)
        await row(page, SAKURA).getByRole('link', {name: 'Edit Sailor Mercury'}).click()
        await expect(page.getByRole('heading', {level: 1, name: 'Edit featured photo'})).toBeVisible()

        await page.locator('#featured-photo').setInputFiles(validUpload('replacement.png'))
        await expect(page.getByAltText('Preview of the selected photo')).toBeVisible()
        await page.getByRole('button', {name: 'Save'}).click()

        await expect(page.getByText('Featured photo saved')).toBeVisible()
        // Replacing a photo stays on the page to follow the processing.
        await expect(page).toHaveURL(`/admin/featured/${SAKURA}`)
        await expect(page.getByText('Processing the photo. You can leave this page; it keeps going.')).toBeVisible()
        await expect(page.getByText('Current photo', {exact: true})).toBeVisible()

        const processing = (await mockFeaturedRecords(page)).find((entry) => entry.id === SAKURA)!
        expect(processing.imageVersion).toBe('v1') // old photo untouched
        expect(processing.active).toBe(true)
        expect(processing.pendingUpload).toMatchObject({state: 'processing'})
        const newVersion = processing.pendingUpload.version as string
        expect(newVersion).not.toBe('v1')

        // Still on the home page with the old photo while the new one is processing.
        await crumb(page, 'Admin').click()
        await page.locator('a.v-card[href="/admin/featured"]').click()
        await expect(row(page, SAKURA)).toContainText('Shown with the current photo; the new photo is still processing')
        await expect(row(page, SAKURA).getByRole('switch')).toBeChecked()
        await crumb(page, 'Home').click()
        await expect(page.getByTestId('featured-showcase')).toBeVisible()
        await expect(page.getByTestId('featured-slide').first().locator('img')).toHaveAttribute('src', /featured-sakura\/v1\.webp/)

        // The new photo becomes ready: the version is swapped and the list catches up by polling.
        await page.getByRole('navigation', {name: /Navigation/}).getByRole('link', {name: 'Admin', exact: true}).click()
        await page.locator('a.v-card[href="/admin/featured"]').click()
        await simulateProcessed(page, SAKURA)
        await expect(row(page, SAKURA)).toContainText('Shown, position 1 of 4', {timeout: 15_000})
        const ready = (await mockFeaturedRecords(page)).find((entry) => entry.id === SAKURA)!
        expect(ready.imageVersion).toBe(newVersion)
        expect(ready.pendingUpload).toBeUndefined()
      })

      test('a failed replacement keeps the old photo and says why', async ({page}) => {
        await signInAsPersona(page, persona)
        await page.goto(`/admin/featured/${SAKURA}`)
        await page.locator('#featured-photo').setInputFiles(validUpload())
        await page.getByRole('button', {name: 'Save'}).click()
        await expect(page.getByText('Processing the photo.')).toBeVisible()

        await simulateFailed(page, SAKURA, 'corrupt')
        const alert = page.getByRole('alert').filter({hasText: 'The photo could not be processed'})
        await expect(alert).toContainText('the file is damaged and could not be read. Replace the photo to try again.', {timeout: 15_000})
        await expect(alert.getByRole('button', {name: 'Replace photo'})).toBeVisible()
        await expect(page.getByText('Current photo', {exact: true})).toBeVisible()
        expect((await mockFeaturedRecords(page)).find((entry) => entry.id === SAKURA)!.imageVersion).toBe('v1')
      })

      test('an entry whose photo failed shows the reason and cannot be switched on', async ({page}) => {
        await signInAsPersona(page, persona)
        await page.goto(`/admin/featured/${FAILED}`)

        await expect(page.getByRole('alert').filter({hasText: 'The photo could not be processed: the photo is too small. Replace the photo to try again.'})).toBeVisible()
        await expect(page.getByRole('button', {name: 'Replace photo'})).toBeVisible()
        await expect(page.getByRole('switch', {name: 'Show on home page'})).toHaveAttribute('aria-disabled', 'true')
        await expect(page.getByText('Current photo', {exact: true})).toHaveCount(0)
      })

      test('an entry that is still processing says so, then reflects a failure found by polling', async ({page}) => {
        await signInAsPersona(page, persona)
        await page.goto(`/admin/featured/${PROCESSING}`)

        await expect(page.getByText('Processing the photo. You can leave this page; it keeps going.')).toBeVisible()
        await simulateFailed(page, PROCESSING, 'notAnImage')
        await expect(page.getByRole('alert').filter({hasText: 'this file is not a supported image'})).toBeVisible({timeout: 15_000})
      })

      test('an unknown entry says "not found" with a heading and a way back, not an empty form', async ({page}) => {
        await signInAsPersona(page, persona)
        await page.goto('/admin/featured/does-not-exist')

        await expect(page.getByRole('heading', {level: 1, name: 'Featured photo not found'})).toBeVisible()
        await expect(page.getByRole('heading', {level: 1})).toHaveCount(1)
        await expect(page.getByText('This photo does not exist (any more).')).toBeVisible()
        await expect(page.getByRole('alert')).toHaveCount(0)
        await expect(form(page)).toHaveCount(0)
        await page.getByRole('link', {name: 'Back to list'}).click()
        await expect(page).toHaveURL('/admin/featured')
      })

      test('a load failure is not "not found": it offers Try again and recovers', async ({page}) => {
        await signInAsPersona(page, persona)
        await page.evaluate(() => window.__E2E_MOCK__!.setFlags({forceFeaturedLoadFailure: true}))
        await gotoInApp(page, `/admin/featured/${KAI}`)

        await expect(page.getByRole('alert').filter({hasText: 'Could not load the featured photos'})).toBeVisible()
        await expect(page.getByRole('heading', {level: 1, name: 'Edit featured photo'})).toBeVisible()
        await expect(page.getByText('Featured photo not found')).toHaveCount(0)
        await expect(page.getByRole('link', {name: 'Back to list'})).toBeVisible()
        await expect(form(page)).toHaveCount(0)

        await page.evaluate(() => window.__E2E_MOCK__!.setFlags({forceFeaturedLoadFailure: false}))
        await page.getByRole('button', {name: 'Try again'}).click()
        await expect(form(page)).toBeVisible()
      })
    })

    test.describe('accessibility', () => {
      test('visibility switches expose role="switch"; the sections are real lists', async ({page}) => {
        await openList(page, persona)

        // Scoped to <main>: the navigation has its own Dark Mode switch.
        const main = page.getByRole('main')
        await expect(main.getByRole('switch')).toHaveCount(7)
        await expect(main.locator('input[type="checkbox"]')).toHaveCount(7)
        await expect(main.locator('input[type="checkbox"]:not([role="switch"])')).toHaveCount(0)
        await expect(onHomeSection(page).getByRole('list')).toBeVisible()
        await expect(onHomeSection(page).getByRole('listitem')).toHaveCount(4)
        await expect(notShownSection(page).getByRole('list')).toBeVisible()
        await expect(notShownSection(page).getByRole('listitem')).toHaveCount(3)
      })

      test('a failed list load offers Try again and recovers', async ({page}) => {
        await signInAsPersona(page, persona)
        await page.evaluate(() => window.__E2E_MOCK__!.setFlags({forceFeaturedLoadFailure: true}))
        await gotoInApp(page, '/admin/featured')

        const failure = page.getByRole('alert').filter({hasText: 'Could not load the featured photos'})
        await expect(failure).toBeVisible()
        await expect(page.getByTestId('featured-on-home-section')).toHaveCount(0)

        await page.evaluate(() => window.__E2E_MOCK__!.setFlags({forceFeaturedLoadFailure: false}))
        await failure.getByRole('button', {name: 'Try again'}).click()
        await expect(failure).toHaveCount(0)
        expect(await rowIds(onHomeSection(page))).toEqual([SAKURA, KAI, MIRA, THEO])
      })

      test('a photo that finishes processing is announced politely, once, with the entry name', async ({page}) => {
        await openList(page, persona)
        await expect(liveRegion(page)).toHaveText('')

        await simulateProcessed(page, PROCESSING)
        await expect(liveRegion(page)).toHaveText('Knight: photo is ready', {timeout: 15_000})
        await expect(liveRegion(page)).toHaveAttribute('aria-live', 'polite')
      })

      test('a photo that fails processing is announced with the reason', async ({page}) => {
        await openList(page, persona)

        await simulateFailed(page, PROCESSING, 'corrupt')
        await expect(liveRegion(page)).toHaveText(
          'Knight: processing failed, the file is damaged and could not be read',
          {timeout: 15_000},
        )
      })

      test('the add form marks required fields with "(required)" and optional ones as optional', async ({page}) => {
        await signInAsPersona(page, persona)
        await page.goto('/admin/featured/add')

        await expect(page.locator('#featured-photo')).toHaveAttribute('aria-required', 'true')
        await expect(page.getByRole('textbox', {name: 'Photo description (alt text) (required)'})).toHaveAttribute('aria-required', 'true')
        const cosplayer = page.getByTestId('featured-cosplayer-credit')
        await expect(cosplayer.getByRole('combobox', {name: 'Search members (required)'})).toHaveAttribute('aria-required', 'true')
        await cosplayer.getByRole('radio', {name: 'Not a member'}).check()
        await expect(cosplayer.getByRole('textbox', {name: 'Name (required)'})).toHaveAttribute('aria-required', 'true')

        // The photographer is optional: no "(required)" there; the year says it is optional like the other fields.
        const photographer = page.getByTestId('featured-photographer-credit')
        await expect(photographer.getByRole('combobox', {name: 'Search members', exact: true})).toBeVisible()
        await expect(photographer.getByText('(required)')).toHaveCount(0)
        await expect(page.getByText('Optional. The year the photo was taken.')).toBeVisible()
      })

      test('editing an entry that has a photo does not mark the photo as required', async ({page}) => {
        await signInAsPersona(page, persona)
        await page.goto(`/admin/featured/${KAI}`)

        await expect(page.locator('#featured-photo')).not.toHaveAttribute('aria-required', /.*/)
      })

      test('the secondary form button says "Back to list" while pristine and "Cancel" once there are changes', async ({page}) => {
        await signInAsPersona(page, persona)
        await page.goto('/admin/featured/add')

        await expect(page.getByRole('link', {name: 'Back to list'})).toHaveAttribute('href', '/admin/featured')
        await expect(page.getByRole('link', {name: 'Cancel'})).toHaveCount(0)

        await page.getByRole('textbox', {name: 'Photo description (alt text)'}).fill('Typing')
        await expect(page.getByRole('link', {name: 'Cancel'})).toBeVisible()
        await expect(page.getByRole('link', {name: 'Back to list'})).toHaveCount(0)
      })

      test('the member search reports the number of results in a polite status line', async ({page}) => {
        await signInAsPersona(page, persona)
        await page.goto('/admin/featured/add')

        const cosplayer = page.getByTestId('featured-cosplayer-credit')
        const status = cosplayer.getByTestId('featured-member-status')
        await expect(status).toHaveAttribute('role', 'status')
        await expect(status).toHaveText('')

        await cosplayer.getByRole('combobox', {name: 'Search members'}).fill('Sak')
        await expect(status).toHaveText(/^\d+ members? found$/)

        await cosplayer.getByRole('combobox', {name: 'Search members'}).fill('qqqqqq')
        await expect(status).toHaveText('No members found')
      })

      test('the photo stage region is a status without a duplicate label and hides the progress bar from assistive tech', async ({page}) => {
        await signInAsPersona(page, persona)
        await page.goto(`/admin/featured/${PROCESSING}`)

        const stage = page.getByTestId('featured-photo-stage')
        await expect(stage).toHaveAttribute('role', 'status')
        await expect(stage).not.toHaveAttribute('aria-label', /.*/)
        await expect(stage.getByText('Processing the photo.')).toBeVisible()
        await expect(stage.locator('[role="progressbar"]')).toHaveAttribute('aria-hidden', 'true')
      })
    })

    test.describe('delete', () => {
      test('the dialog names the entry, warns, and Cancel keeps it and returns focus', async ({page}) => {
        await openList(page, persona)

        const trigger = row(page, SAKURA).getByRole('button', {name: 'Delete Sailor Mercury'})
        await trigger.click()

        const dialog = page.getByTestId('featured-delete-dialog')
        await expect(dialog).toBeVisible()
        // The dialog is named by a real heading.
        await expect(page.getByRole('dialog', {name: 'Delete this featured photo?'})).toBeVisible()
        await expect(dialog.getByRole('heading', {level: 2, name: 'Delete this featured photo?'})).toBeVisible()
        await expect(dialog.getByText('Sailor Mercury')).toBeVisible()
        await expect(dialog.getByText('This removes the photo files permanently and cannot be undone.')).toBeVisible()
        await expect(dialog.getByText('This photo is currently shown on the home page.')).toBeVisible()
        await expect(dialog.getByRole('button', {name: 'Cancel'})).toBeVisible()
        await expect(dialog.getByRole('button', {name: 'Deactivate instead'})).toBeVisible()
        await expect(dialog.getByRole('button', {name: 'Delete permanently'})).toBeVisible()

        await dialog.getByRole('button', {name: 'Cancel'}).click()
        await expect(dialog).toBeHidden()
        await expect(row(page, SAKURA)).toBeVisible()
        await expect(trigger).toBeFocused()
        expect(await mockFeaturedRecords(page)).toHaveLength(7)
      })

      test('Escape closes the dialog without deleting', async ({page}) => {
        await openList(page, persona)
        await row(page, SAKURA).getByRole('button', {name: 'Delete Sailor Mercury'}).click()
        await expect(page.getByTestId('featured-delete-dialog')).toBeVisible()

        await pressEscapeInDialog(page)
        await expect(page.getByTestId('featured-delete-dialog')).toBeHidden()
        await expect(row(page, SAKURA)).toBeVisible()
      })

      test('"Deactivate instead" hides the entry from the home page without deleting it', async ({page}) => {
        await openList(page, persona)
        await row(page, SAKURA).getByRole('button', {name: 'Delete Sailor Mercury'}).click()

        await page.getByTestId('featured-delete-dialog').getByRole('button', {name: 'Deactivate instead'}).click()

        await expect(page.getByTestId('featured-delete-dialog')).toBeHidden()
        await expect(row(page, SAKURA)).toContainText('Hidden: switched off')
        // Focus does not fall back to <body>: it lands on the entry's switch in its new section.
        await expect(switchOf(page, 'Sailor Mercury')).toBeFocused()
        await expect(page.getByRole('heading', {level: 2, name: 'On the home page (3 of 12)'})).toBeVisible()
        await expect(page.getByRole('heading', {level: 2, name: 'Not shown (4)'})).toBeVisible()
        const records = await mockFeaturedRecords(page)
        expect(records).toHaveLength(7)
        expect(records.find((entry) => entry.id === SAKURA)!.active).toBe(false)
      })

      test('a hidden entry has no "Deactivate instead" and no home page warning', async ({page}) => {
        await openList(page, persona)
        await row(page, HIDDEN).getByRole('button', {name: 'Delete Space Pilot'}).click()

        const dialog = page.getByTestId('featured-delete-dialog')
        await expect(dialog).toBeVisible()
        await expect(dialog.getByRole('button', {name: 'Deactivate instead'})).toHaveCount(0)
        await expect(dialog.getByText('This photo is currently shown on the home page.')).toHaveCount(0)
      })

      test('"Delete permanently" removes the entry for good', async ({page}) => {
        await openList(page, persona)
        await row(page, HIDDEN).getByRole('button', {name: 'Delete Space Pilot'}).click()

        await page.getByTestId('featured-delete-dialog').getByRole('button', {name: 'Delete permanently'}).click()

        await expect(page.getByTestId('featured-delete-dialog')).toBeHidden()
        await expect(page.getByText('Featured photo deleted')).toBeVisible()
        await expect(row(page, HIDDEN)).toHaveCount(0)
        await expect(page.getByRole('heading', {level: 2, name: 'Not shown (2)'})).toBeVisible()
        await expect(page.getByRole('heading', {level: 2, name: 'On the home page (4 of 12)'})).toBeVisible()
        // The row is gone: focus moves to the page heading.
        await expect(page.getByRole('heading', {level: 1, name: 'Featured Cosplay'})).toBeFocused()
        const records = await mockFeaturedRecords(page)
        expect(records).toHaveLength(6)
        expect(records.some((entry) => entry.id === HIDDEN)).toBe(false)
      })

      test('deleting a shown entry updates the positions of the others', async ({page}) => {
        await openList(page, persona)
        await row(page, KAI).getByRole('button', {name: 'Delete Geralt'}).click()
        await page.getByTestId('featured-delete-dialog').getByRole('button', {name: 'Delete permanently'}).click()

        await expect(row(page, KAI)).toHaveCount(0)
        await expect(page.getByRole('heading', {level: 2, name: 'On the home page (3 of 12)'})).toBeVisible()
        await expect(row(page, MIRA)).toContainText('Shown, position 2 of 3')
      })

      test('a failed delete keeps the dialog open with an explanation and removes nothing', async ({page}) => {
        await openList(page, persona)
        await page.evaluate(() => window.__E2E_MOCK__!.setFlags({forceFeaturedRemoveFailure: true}))
        await row(page, HIDDEN).getByRole('button', {name: 'Delete Space Pilot'}).click()

        const dialog = page.getByTestId('featured-delete-dialog')
        await dialog.getByRole('button', {name: 'Delete permanently'}).click()

        await expect(dialog.getByRole('alert')).toContainText('Could not delete this photo. Nothing was removed, please try again.')
        await expect(dialog).toBeVisible()
        await expect(page.getByText(/Could not delete the featured photo/)).toBeVisible()
        await expect(row(page, HIDDEN)).toBeVisible()
        expect(await mockFeaturedRecords(page)).toHaveLength(7)

        // Trying again works once the backend does.
        await page.evaluate(() => window.__E2E_MOCK__!.setFlags({forceFeaturedRemoveFailure: false}))
        await dialog.getByRole('button', {name: 'Delete permanently'}).click()
        await expect(row(page, HIDDEN)).toHaveCount(0)
      })
    })

    test.describe('unsaved changes guard', () => {
      test('leaving a pristine form does not ask', async ({page}) => {
        await openList(page, persona)
        await page.getByRole('link', {name: 'Add featured photo'}).click()
        await expect(form(page)).toBeVisible()

        await page.getByRole('link', {name: 'Back to list'}).click()
        await expect(page).toHaveURL('/admin/featured')
        await expect(page.getByTestId('featured-leave-dialog')).toHaveCount(0)
      })

      test('leaving a dirty form asks; "Keep editing" stays with the input intact', async ({page}) => {
        await openList(page, persona)
        await page.getByRole('link', {name: 'Add featured photo'}).click()
        await page.getByRole('textbox', {name: 'Photo description (alt text)'}).fill('Work in progress')

        await page.getByRole('link', {name: 'Cancel'}).click()

        const dialog = page.getByTestId('featured-leave-dialog')
        await expect(dialog).toBeVisible()
        await expect(page.getByRole('dialog', {name: 'Discard unsaved changes?'})).toBeVisible()
        await expect(dialog.getByRole('heading', {level: 2, name: 'Discard unsaved changes?'})).toBeVisible()
        await expect(dialog.getByText('You have changes that are not saved yet. If you leave now, they are lost.')).toBeVisible()
        // Focus moves into the dialog, onto the safe choice.
        await expect(dialog.getByRole('button', {name: 'Keep editing'})).toBeFocused()

        await dialog.getByRole('button', {name: 'Keep editing'}).click()
        await expect(dialog).toBeHidden()
        await expect(page).toHaveURL('/admin/featured/add')
        await expect(page.getByRole('textbox', {name: 'Photo description (alt text)'})).toHaveValue('Work in progress')
      })

      test('"Discard changes" leaves; Escape counts as keep editing', async ({page}) => {
        await openList(page, persona)
        await page.getByRole('link', {name: 'Add featured photo'}).click()
        await page.getByRole('textbox', {name: 'Photo description (alt text)'}).fill('Work in progress')

        await crumb(page, 'Featured Cosplay').click()
        const dialog = page.getByTestId('featured-leave-dialog')
        await expect(dialog).toBeVisible()
        await pressEscapeInDialog(page)
        await expect(dialog).toBeHidden()
        await expect(page).toHaveURL('/admin/featured/add')

        await crumb(page, 'Featured Cosplay').click()
        await dialog.getByRole('button', {name: 'Discard changes'}).click()
        await expect(page).toHaveURL('/admin/featured')
        // Nothing was created.
        expect(await mockFeaturedRecords(page)).toHaveLength(7)
      })

      test('a selected photo alone counts as unsaved work', async ({page}) => {
        await signInAsPersona(page, persona)
        await page.goto(`/admin/featured/${KAI}`)
        await page.locator('#featured-photo').setInputFiles(validUpload())
        await expect(page.getByAltText('Preview of the selected photo')).toBeVisible()

        await page.getByRole('link', {name: 'Cancel'}).click()
        await expect(page.getByTestId('featured-leave-dialog')).toBeVisible()
      })

      test('editing an existing entry is guarded too, and saving lifts the guard', async ({page}) => {
        await signInAsPersona(page, persona)
        await page.goto(`/admin/featured/${KAI}`)
        await page.getByRole('textbox', {name: 'Event'}).fill('Another event')
        await page.getByRole('link', {name: 'Cancel'}).click()
        await expect(page.getByTestId('featured-leave-dialog')).toBeVisible()
        await page.getByTestId('featured-leave-dialog').getByRole('button', {name: 'Keep editing'}).click()

        await page.getByRole('button', {name: 'Save'}).click()
        await expect(page).toHaveURL('/admin/featured')
        await expect(page.getByTestId('featured-leave-dialog')).toHaveCount(0)
      })

      test('reloading or closing the tab asks through the browser while the form is dirty', async ({page}) => {
        await signInAsPersona(page, persona)
        await page.goto('/admin/featured/add')

        const prevented = () =>
          page.evaluate(() => {
            const event = new Event('beforeunload', {cancelable: true})
            window.dispatchEvent(event)
            return event.defaultPrevented
          })

        expect(await prevented()).toBe(false)
        await page.getByRole('textbox', {name: 'Photo description (alt text)'}).fill('Dirty')
        expect(await prevented()).toBe(true)
      })
    })
  })
}
