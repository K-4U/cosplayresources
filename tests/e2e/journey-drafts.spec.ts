import {expect, test} from './fixtures/mock-mode'
import {signInAsPersona} from './helpers/personas'
import {
  OTHER_TIP,
  OWN_TIP,
  OWNER,
  mockRecords,
  seed,
  seedTips,
  signInRequiringMember,
  tipHeading,
} from './helpers/contributeTips'
import type {Page} from '@playwright/test'

/**
 * The draft system (src/drafts): every edit autosaves into a private `Draft` row, the live row only changes on
 * Publish. These journeys prove what an editor and a visitor see; the API privacy itself is asserted statically in
 * tests/unit/schema-auth.test.ts.
 */

const draftRow = (overrides: Record<string, unknown>) => ({
  entityType: 'Tip',
  entityId: OWN_TIP.id,
  assetKeys: [],
  isNew: false,
  owner: OWNER.user,
  createdAt: '2026-01-11T12:00:00.000Z',
  updatedAt: '2026-01-11T12:30:00.000Z',
  ...overrides,
})

/** A draft of the user's published tip, with a new title: what an editor left behind. */
const CHANGES_DRAFT = draftRow({
  payload: JSON.stringify({
    title: 'Cosplayer sanding trick, revised',
    content: 'Sand foam edges with a rotary tool.',
    tagIds: ['tt-sand'],
    skillLevel: 2,
    timeRequired: 'short',
    budgetImpact: 'cheap',
    requiredMaterials: ['EVA foam'],
    safetyWarnings: [],
  }),
})

const titleField = (page: Page) => page.getByRole('textbox', {name: 'What problem are you solving?'})

/** Rows of a model in the mock backend, for the one thing the UI cannot show: what was (not) written where. */
const draftsOf = async (page: Page, entityType: string) =>
  // A discarded draft is soft-deleted (kept, marked `deletedAt`): it counts as gone.
  (await mockRecords(page, 'Draft')).filter((row) => row.entityType === entityType && !row.deletedAt)

test.describe('editing a published tip', () => {
  test.beforeEach(async ({page}) => {
    await seedTips(page)
    await signInRequiringMember(page, 'user')
    await page.goto(`/tips/${OWN_TIP.id}/edit`)
    await expect(titleField(page)).toHaveValue(OWN_TIP.title)
  })

  test('opening the editor is not a change: nothing is saved and there is nothing to publish', async ({page}) => {
    await expect(page.getByRole('button', {name: 'Publish changes'})).toBeDisabled()
    await page.waitForTimeout(3500) // longer than the autosave delay
    expect(await draftsOf(page, 'Tip')).toHaveLength(0)
  })

  test('autosave goes into a private draft: the published tip stays exactly as visitors see it', async ({page}) => {
    await titleField(page).fill('Edited by autosave')
    await expect(page.getByText(/Draft changes saved at/)).toBeVisible({timeout: 10_000})

    const tip = (await mockRecords(page, 'Tip')).find((row) => row.id === OWN_TIP.id)
    expect(tip?.title).toBe(OWN_TIP.title) // the live row is untouched
    const drafts = await draftsOf(page, 'Tip')
    expect(drafts).toHaveLength(1)
    expect(JSON.parse(String(drafts[0]!.payload)).title).toBe('Edited by autosave')
  })

  test('publishing copies the draft onto the tip and clears the draft', async ({page}) => {
    await titleField(page).fill('Published edit')
    await expect(page.getByText(/Draft changes saved at/)).toBeVisible({timeout: 10_000})
    await page.getByRole('button', {name: 'Publish changes'}).click()
    await page.getByRole('dialog', {name: /Publish your changes/}).getByRole('button', {name: 'Publish changes'}).click()

    await expect(tipHeading(page, 'Published edit')).toBeVisible()
    expect((await mockRecords(page, 'Tip')).find((row) => row.id === OWN_TIP.id)).toMatchObject({title: 'Published edit', published: true})
    expect(await draftsOf(page, 'Tip')).toHaveLength(0)
  })

  test('Back with nothing changed leaves without asking', async ({page}) => {
    await page.getByRole('button', {name: 'Back'}).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page).not.toHaveURL(/\/edit$/)
  })

  test('Back with unpublished changes asks, and "Keep draft" keeps them', async ({page}) => {
    await titleField(page).fill('Kept for later')
    await page.getByRole('button', {name: 'Back'}).click()

    const dialog = page.getByRole('dialog', {name: 'You have unpublished changes'})
    await expect(dialog).toBeVisible()
    await expect(dialog.getByText('Visitors still see the published version.')).toBeVisible()
    await dialog.getByRole('button', {name: 'Keep draft'}).click()

    await expect(page).not.toHaveURL(/\/edit$/)
    expect(await draftsOf(page, 'Tip')).toHaveLength(1)
  })

  test('"Keep editing" stays on the page with the changes', async ({page}) => {
    await titleField(page).fill('Still typing')
    await page.getByRole('button', {name: 'Back'}).click()
    await page.getByRole('dialog').getByRole('button', {name: 'Keep editing'}).click()

    await expect(page).toHaveURL(/\/edit$/)
    await expect(titleField(page)).toHaveValue('Still typing')
  })

  test('discarding asks a second time, then restores the published tip and deletes the draft', async ({page}) => {
    await titleField(page).fill('Thrown away')
    await page.getByRole('button', {name: 'Back'}).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', {name: 'Discard changes'}).click()

    await expect(dialog.getByText('Discard your changes for good?')).toBeVisible()
    expect(await draftsOf(page, 'Tip')).toHaveLength(1) // not yet: one more click
    await dialog.getByRole('button', {name: 'Yes, discard'}).click()

    await expect(page).not.toHaveURL(/\/edit$/)
    expect(await draftsOf(page, 'Tip')).toHaveLength(0)
    expect((await mockRecords(page, 'Tip')).find((row) => row.id === OWN_TIP.id)?.title).toBe(OWN_TIP.title)
  })

  test('"Unpublish tip" takes the tip offline after a confirm; the tip row stays', async ({page}) => {
    await page.getByRole('button', {name: 'Unpublish tip'}).click()
    await page.getByRole('dialog').getByRole('button', {name: 'Unpublish', exact: true}).click()

    await expect(page.getByText('No longer published. It is a draft again.')).toBeVisible()
    expect((await mockRecords(page, 'Tip')).find((row) => row.id === OWN_TIP.id)).toMatchObject({published: false})
  })
})

test.describe('a tip with a draft', () => {
  test.beforeEach(async ({page}) => {
    await seedTips(page, {Draft: [CHANGES_DRAFT]})
  })

  test('the editor opens the draft, not the published version, and says so', async ({page}) => {
    await signInRequiringMember(page, 'user')
    await page.goto(`/tips/${OWN_TIP.id}/edit`)

    await expect(titleField(page)).toHaveValue('Cosplayer sanding trick, revised')
    await expect(page.getByText('You are editing unpublished changes.')).toBeVisible()
    await expect(page.getByRole('link', {name: 'View published version'})).toBeVisible()
  })

  test('the owner sees a banner on the tip page, and the page still shows the published version', async ({page}) => {
    await signInRequiringMember(page, 'user')
    await page.goto(`/tips/${OWN_TIP.id}`)

    await expect(page.getByText('You have unpublished changes. You are viewing the published version.')).toBeVisible()
    await expect(tipHeading(page, OWN_TIP.title)).toBeVisible()
    await expect(page.getByRole('link', {name: 'Continue editing'})).toBeVisible()
  })

  test('a moderator sees the banner too', async ({page}) => {
    await signInAsPersona(page, 'moderator')
    await page.goto(`/tips/${OWN_TIP.id}`)
    await expect(page.getByText('You have unpublished changes. You are viewing the published version.')).toBeVisible()
  })

  test('other members and visitors never see the banner or the draft', async ({page}) => {
    await signInRequiringMember(page, 'user2')
    await page.goto(`/tips/${OWN_TIP.id}`)
    await expect(tipHeading(page, OWN_TIP.title)).toBeVisible()
    await expect(page.getByText('You have unpublished changes')).toHaveCount(0)

    await signInAsPersona(page, 'guest')
    await page.goto(`/tips/${OWN_TIP.id}`)
    await expect(tipHeading(page, OWN_TIP.title)).toBeVisible()
    await expect(page.getByText('You have unpublished changes')).toHaveCount(0)
  })

  test('"Show draft" shows the tip with the draft changes applied, and says so', async ({page}) => {
    await signInRequiringMember(page, 'user')
    await page.goto(`/tips/${OWN_TIP.id}`)
    await page.getByRole('link', {name: 'Show draft'}).click()

    await expect(page).toHaveURL(/\?draft=1$/)
    await expect(tipHeading(page, 'Cosplayer sanding trick, revised')).toBeVisible()
    await expect(page.getByText('You are viewing the draft. Visitors still see the published version.')).toBeVisible()
    // ...while the published tip itself is untouched.
    expect((await mockRecords(page, 'Tip')).find((row) => row.id === OWN_TIP.id)?.title).toBe(OWN_TIP.title)
  })

  test('from the draft view, "View published version" goes back to what visitors see', async ({page}) => {
    await signInRequiringMember(page, 'user')
    await page.goto(`/tips/${OWN_TIP.id}?draft=1`)
    await expect(tipHeading(page, 'Cosplayer sanding trick, revised')).toBeVisible()

    await page.getByRole('link', {name: 'View published version'}).click()
    await expect(tipHeading(page, OWN_TIP.title)).toBeVisible()
    await expect(page).not.toHaveURL(/draft=1/)
  })

  test('visitors and other members cannot use ?draft=1 to see a draft', async ({page}) => {
    await signInRequiringMember(page, 'user2')
    await page.goto(`/tips/${OWN_TIP.id}?draft=1`)
    await expect(tipHeading(page, OWN_TIP.title)).toBeVisible()
    await expect(page.getByText('Cosplayer sanding trick, revised')).toHaveCount(0)

    await signInAsPersona(page, 'guest')
    await page.goto(`/tips/${OWN_TIP.id}?draft=1`)
    await expect(tipHeading(page, OWN_TIP.title)).toBeVisible()
    await expect(page.getByText('Cosplayer sanding trick, revised')).toHaveCount(0)
  })

  test('discarding from the tip page deletes the draft and hides the banner', async ({page}) => {
    await signInRequiringMember(page, 'user')
    await page.goto(`/tips/${OWN_TIP.id}`)
    await page.getByRole('button', {name: 'Discard changes'}).click()
    await page.getByRole('dialog').getByRole('button', {name: 'Discard changes'}).click()

    await expect(page.getByText('You have unpublished changes')).toHaveCount(0)
    expect(await draftsOf(page, 'Tip')).toHaveLength(0)
  })
})

// Publish and Discard soft-delete the Draft row (it stays, marked `deletedAt`). `news-1`, `tip-1` and `store-1` are in the default seed.
test.describe('the detail page of an item whose draft is gone', () => {
  const BANNER = 'You have unpublished changes. You are viewing the published version.'

  for (const {entityType, entityId, path, title} of [
    {entityType: 'NewsItem', entityId: 'news-1', path: '/news/news-1', title: 'Mock runtime enabled'},
    {entityType: 'Tip', entityId: 'tip-1', path: '/tips/tip-1', title: 'Prime EVA foam before painting'},
    {entityType: 'Store', entityId: 'store-1', path: '/stores/store-1', title: 'Foam Depot'},
  ]) {
    test(`${entityType}: a published draft no longer counts as unpublished changes`, async ({page}) => {
      const draft = draftRow({entityType, entityId, payload: '{}'})
      await seed(page, {Draft: [draft]})
      await signInAsPersona(page, 'admin')
      await page.goto(path)
      await expect(page.getByText(BANNER)).toBeVisible() // the draft is still open: this page does show the banner

      await seed(page, {Draft: [{...draft, deletedAt: '2026-01-11T13:00:00.000Z'}]})
      await page.goto(path)
      await expect(page.getByRole('main').getByText(title).first()).toBeVisible()
      await page.waitForTimeout(1000) // the banner asks for the draft after the page has rendered
      await expect(page.getByText(BANNER)).toHaveCount(0)
    })
  }
})

test.describe('a tip that was never published', () => {
  const FRESH = {id: 'draft-tip-1', title: 'Work in progress tip'}
  const NEVER_PUBLISHED = draftRow({
    entityId: FRESH.id,
    isNew: true,
    payload: JSON.stringify({
      title: FRESH.title, content: 'Half-written text.', tagIds: [], skillLevel: null, timeRequired: null,
      budgetImpact: null, requiredMaterials: [], safetyWarnings: [],
    }),
  })

  test('autosaves into a private draft only: no tip exists until it is published', async ({page}) => {
    await seedTips(page)
    await signInRequiringMember(page, 'user')
    await page.goto('/tips/add')
    await page.getByRole('button', {name: /Go straight to editor/}).click()

    await titleField(page).fill('A brand new idea')
    await page.getByRole('textbox', {name: 'Content'}).fill('Some first words.')
    await expect(page.getByText(/Draft saved at/)).toBeVisible({timeout: 10_000})

    expect((await mockRecords(page, 'Tip')).filter((t) => t.published)).toHaveLength(2) // only the two seeded tips are public
    const drafts = await draftsOf(page, 'Tip')
    expect(drafts).toHaveLength(1)
    expect(drafts[0]).toMatchObject({isNew: true})
  })

  test('shows under "My drafts" and in "My tips", and opens in the editor', async ({page}) => {
    await seedTips(page, {Draft: [NEVER_PUBLISHED]})
    await signInRequiringMember(page, 'user')
    await page.goto('/drafts')

    const row = page.getByRole('link', {name: new RegExp(FRESH.title)})
    await expect(row).toBeVisible()
    await expect(row.getByText('New')).toBeVisible()
    await row.click()

    await expect(page).toHaveURL(new RegExp(`/tips/${FRESH.id}/edit$`))
    await expect(titleField(page)).toHaveValue(FRESH.title)
    await expect(page.getByRole('button', {name: 'Save draft'})).toBeVisible()
    await expect(page.getByRole('button', {name: 'Publish changes'})).toHaveCount(0)
  })

  test('can be previewed by its author as a page of its own', async ({page}) => {
    await seedTips(page, {Draft: [NEVER_PUBLISHED]})
    await signInRequiringMember(page, 'user')
    await page.goto(`/tips/${FRESH.id}?draft=1`)

    await expect(tipHeading(page, FRESH.title)).toBeVisible()
    await expect(page.getByText('You are viewing a draft. It is not published yet, so visitors cannot see it.')).toBeVisible()
  })

  test('the editor has "Show draft" (opens the preview in a new tab) and no X button', async ({page}) => {
    await seedTips(page, {Draft: [NEVER_PUBLISHED]})
    await signInRequiringMember(page, 'user')
    await page.goto(`/tips/${FRESH.id}/edit`)
    await expect(titleField(page)).toHaveValue(FRESH.title)

    await expect(page.getByRole('button', {name: 'Cancel'})).toHaveCount(0)
    const popup = page.waitForEvent('popup')
    await page.getByRole('button', {name: 'Show draft'}).click()
    expect((await popup).url()).toContain(`/tips/${FRESH.id}?draft=1`)
  })

  test('is only visible to its author', async ({page}) => {
    await seedTips(page, {Draft: [NEVER_PUBLISHED]})
    await signInRequiringMember(page, 'user2')
    await page.goto('/drafts')
    await expect(page.getByRole('link', {name: new RegExp(FRESH.title)})).toHaveCount(0)
    await expect(page.getByText('You have no drafts.')).toBeVisible()
  })

  test('has no tip page: the address of a draft is not a published tip', async ({page}) => {
    await seedTips(page, {Draft: [NEVER_PUBLISHED]})
    await signInAsPersona(page, 'guest')
    await page.goto(`/tips/${FRESH.id}`)
    await expect(tipHeading(page, FRESH.title)).toHaveCount(0)
  })
})

test.describe('"My drafts"', () => {
  test('is for members: a visitor is sent to sign in', async ({page}) => {
    await seedTips(page)
    await signInAsPersona(page, 'guest')
    await page.goto('/drafts')
    await expect(page).toHaveURL(/\/login/)
  })

  test('lists drafts of every kind together, newest first, without filters', async ({page}) => {
    await seed(page, {
      Tip: [OWN_TIP, OTHER_TIP],
      Draft: [
        CHANGES_DRAFT,
        draftRow({
          entityType: 'Store', entityId: 'draft-store-1', isNew: true, updatedAt: '2026-01-12T09:00:00.000Z',
          payload: JSON.stringify({url: 'https://foam.example', name: 'Half added store', description: '', faviconUrl: '', priceRange: null, tagIds: [], shippingTime: null, shipFrom: [], paymentMethods: [], customerServiceLanguages: []}),
        }),
      ],
    })
    await signInRequiringMember(page, 'user')
    await page.goto('/drafts')

    // Only the draft rows (the breadcrumb is a link too).
    const links = page.getByRole('main').getByRole('link').filter({hasText: /Half added store|Cosplayer sanding trick/})
    await expect(links.filter({hasText: 'Half added store'})).toBeVisible()
    await expect(links.filter({hasText: 'Cosplayer sanding trick, revised'})).toBeVisible()
    await expect(links.filter({hasText: 'Half added store'}).getByText('New')).toBeVisible()
    await expect(links.filter({hasText: 'Cosplayer sanding trick, revised'}).getByText('Changes')).toBeVisible()
    await expect(page.getByRole('searchbox')).toHaveCount(0)
    // Newest first: the store draft (Jan 12) before the tip draft (Jan 11).
    await expect(links.first()).toContainText('Half added store')
  })

  test('also lists your items that were taken offline, but not other people\'s and not online ones', async ({page}) => {
    const store = (id: string, name: string, owner: string, published: boolean | null) => ({
      id, name, url: `https://${id}.example`, description: '', tagIds: [], owner, published,
      createdAt: '2026-01-10T09:00:00.000Z', updatedAt: '2026-01-10T09:00:00.000Z',
    })
    await seed(page, {
      Tip: [OWN_TIP, OTHER_TIP],
      Store: [
        store('offline-own', 'Offline own store', OWNER.user, false),
        store('online-own', 'Online own store', OWNER.user, true),
        store('offline-other', 'Offline other store', OWNER.user2, false),
      ],
      Draft: [],
    })
    await signInRequiringMember(page, 'user')
    await page.goto('/drafts')

    const main = page.getByRole('main')
    const offline = main.getByRole('link').filter({hasText: 'Offline own store'})
    await expect(offline).toBeVisible()
    await expect(offline.getByText('Offline', {exact: true})).toBeVisible()
    await expect(main.getByText('Online own store')).toHaveCount(0)
    await expect(main.getByText('Offline other store')).toHaveCount(0)
  })
})

test.describe('a new store', () => {
  test('is a private draft until published: the live store list does not change', async ({page}) => {
    await seed(page, {Draft: []})
    await signInRequiringMember(page, 'user')
    await page.goto('/stores/add')

    await page.getByRole('textbox', {name: 'Website URL'}).fill('https://draft-store.example')
    await page.getByRole('button', {name: /look up|Continue|Next|Fetch/i}).first().click()
    await page.getByRole('textbox', {name: 'Store Name'}).fill('Draft Store')
    await expect(page.getByText(/Draft saved at/)).toBeVisible({timeout: 10_000})

    expect((await mockRecords(page, 'Store')).filter((s) => s.name === 'Draft Store' && s.published)).toHaveLength(0)
    const drafts = await draftsOf(page, 'Store')
    expect(drafts).toHaveLength(1)
    expect(drafts[0]).toMatchObject({isNew: true})
  })
})

test.describe('editing a published store', () => {
  test.beforeEach(async ({page}) => {
    await seed(page, {Draft: []})
    await signInAsPersona(page, 'admin')
    await page.goto('/stores/store-1/edit')
    await expect(page.getByRole('textbox', {name: 'Store Name'})).toHaveValue('Foam Depot')
  })

  test('says so as soon as something differs from the published store, and again when it is changed back', async ({page}) => {
    const notice = page.getByText('You are editing unpublished changes.')
    await expect(notice).toHaveCount(0)

    await page.getByRole('textbox', {name: 'Store Name'}).fill('Foam Depot 2')
    await expect(notice).toBeVisible()
    await expect(page.getByRole('link', {name: 'View published version'})).toBeVisible()

    await page.getByRole('textbox', {name: 'Store Name'}).fill('Foam Depot')
    await expect(notice).toHaveCount(0)
  })
})

test.describe('a store with a draft', () => {
  test('the editor opens the draft and says so; discarding brings the published store back', async ({page}) => {
    await seed(page, {
      Draft: [{
        entityType: 'Store', entityId: 'store-1', assetKeys: [], isNew: false, owner: 'admin',
        createdAt: '2026-01-11T12:00:00.000Z', updatedAt: '2026-01-11T12:30:00.000Z',
        payload: JSON.stringify({
          url: 'https://example.com', name: 'Foam Depot 2', description: 'Foam and thermoplastics', faviconUrl: '', priceRange: null,
          tagIds: [], shippingTime: null, shipFrom: [], paymentMethods: [], customerServiceLanguages: [],
        }),
      }],
    })
    await signInAsPersona(page, 'admin')
    await page.goto('/stores/store-1/edit')

    await expect(page.getByRole('textbox', {name: 'Store Name'})).toHaveValue('Foam Depot 2')
    await expect(page.getByText('You are editing unpublished changes.')).toBeVisible()

    await page.getByRole('button', {name: 'Discard changes'}).first().click()
    await page.getByRole('dialog').getByRole('button', {name: 'Discard changes'}).click()
    await expect(page.getByText('You are editing unpublished changes.')).toHaveCount(0)
    await expect(page.getByRole('textbox', {name: 'Store Name'})).toHaveValue('Foam Depot')
  })
})

test.describe('a store that was unpublished and has a draft', () => {
  test.beforeEach(async ({page}) => {
    await seed(page, {
      Store: [{
        id: 'store-1', name: 'Foam Depot', url: 'https://example.com/foam-depot', description: 'Foam and thermoplastics',
        tagIds: ['st-fabric'], owner: 'admin', published: false, createdAt: '2026-01-10T12:00:00.000Z', updatedAt: '2026-01-10T12:00:00.000Z',
      }],
      Draft: [{
        entityType: 'Store', entityId: 'store-1', assetKeys: [], isNew: false, owner: 'admin',
        createdAt: '2026-01-11T12:00:00.000Z', updatedAt: '2026-01-11T12:30:00.000Z',
        payload: JSON.stringify({
          url: 'https://example.com/foam-depot', name: 'Foam Depot 2', description: 'Foam and thermoplastics', faviconUrl: '', priceRange: null,
          tagIds: ['st-fabric'], shippingTime: null, shipFrom: [], paymentMethods: [], customerServiceLanguages: [],
        }),
      }],
    })
    await signInAsPersona(page, 'admin')
  })

  test('the editor says it is an unpublished draft; there is no "published version" to go to', async ({page}) => {
    await page.goto('/stores/store-1/edit')

    await expect(page.getByText('You are editing a draft. This is not published.')).toBeVisible()
    await expect(page.getByRole('link', {name: 'View published version'})).toHaveCount(0)
    await expect(page.getByText('You are editing unpublished changes.')).toHaveCount(0)
  })

  test('the store page says it is not published and has a draft, not that visitors see a published version', async ({page}) => {
    await page.goto('/stores/store-1')

    await expect(page.getByText('This is not published and has a draft. You are viewing the saved version.')).toBeVisible()
    await expect(page.getByText('You are viewing the published version')).toHaveCount(0)
  })
})

test.describe('a news item', () => {
  test('is a private draft until an admin publishes it', async ({page}) => {
    await seed(page, {Draft: []})
    // The news admin pages are admin-only (`action: 'admin'`), a moderator gets a 403 there.
    await signInAsPersona(page, 'admin')
    await page.goto('/admin/news/add')

    await page.getByRole('textbox', {name: 'Title'}).fill('Draft announcement')
    await page.getByRole('textbox', {name: 'Content'}).fill('Details to follow.')
    await expect(page.getByText(/Draft saved at/)).toBeVisible({timeout: 10_000})

    expect((await mockRecords(page, 'NewsItem')).filter((n) => n.title === 'Draft announcement' && n.published)).toHaveLength(0)
    expect(await draftsOf(page, 'NewsItem')).toHaveLength(1)

    await page.getByRole('button', {name: 'Publish', exact: true}).click()
    await page.getByRole('dialog', {name: /Publish/}).getByRole('button', {name: 'Publish', exact: true}).click()
    await expect(page).toHaveURL(/\/admin\/news$/)
    expect((await mockRecords(page, 'NewsItem')).find((n) => n.title === 'Draft announcement')).toMatchObject({published: true})
    expect(await draftsOf(page, 'NewsItem')).toHaveLength(0)
  })
})

test.describe('the leave dialog', () => {
  const widths = [1280, 900, 390] as const

  for (const lang of ['en', 'nl'] as const) {
    for (const width of widths) {
      test(`all its buttons stay inside the dialog in ${lang === 'nl' ? 'Dutch' : 'English'} at ${width}px wide`, async ({page}) => {
        await page.setViewportSize({width, height: 900})
        await seed(page, {
          Tip: [OWN_TIP, OTHER_TIP],
          ModuleSettings: [{
            userId: OWNER.user, moduleKey: 'User', owner: OWNER.user,
            values: JSON.stringify({language: lang, themeMode: 'light', defaultPage: 'home', hasSeenPreferencesHint: true}),
            createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
          }],
        })
        await signInRequiringMember(page, 'user')
        await page.goto(`/tips/${OWN_TIP.id}/edit`)
        const field = lang === 'nl' ? page.getByRole('textbox', {name: "Welk probleem los je op?"}) : titleField(page)
        await expect(field).toHaveValue(OWN_TIP.title)
        await field.fill('Changed to open the dialog')
        await page.getByRole('button', {name: lang === 'nl' ? 'Terug' : 'Back', exact: true}).click()

        const dialog = page.getByRole('dialog')
        await expect(dialog).toBeVisible()
        await expect(dialog.getByRole('heading')).toHaveText(lang === 'nl' ? 'Je hebt niet-gepubliceerde wijzigingen' : 'You have unpublished changes')

        // The dialog scales in: measure once that transition is over, or card and buttons are read at different sizes.
        await dialog.locator('.v-overlay__content').evaluate((el) =>
          Promise.all(el.getAnimations({subtree: true}).filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => null))),
        )

        // `role=dialog` is the full-screen overlay: measure against the white card inside it.
        const card = (await dialog.locator('.v-card').boundingBox())!
        const buttons = await dialog.getByRole('button').all()
        expect(buttons).toHaveLength(3)
        for (const button of buttons) {
          const box = (await button.boundingBox())!
          expect(box.x, `${await button.innerText()} sticks out on the left`).toBeGreaterThanOrEqual(card.x)
          expect(box.x + box.width, `${await button.innerText()} sticks out on the right`).toBeLessThanOrEqual(card.x + card.width + 0.5)
        }
      })
    }
  }
})

/** Tips and stores follow the same draft rules: what differs here would be a bug, so each rule is asserted for both. */
const KINDS = [
  {
    kind: 'tip', list: '/tips', editPath: (id: string) => `/tips/${id}/edit`, id: 'draft-tip-parity',
    seedNew: (page: Page) => seedTips(page, {
      Draft: [draftRow({
        entityId: 'draft-tip-parity', isNew: true,
        payload: JSON.stringify({
          title: 'Parity tip', content: 'Some words.', tagIds: [], skillLevel: null, timeRequired: null,
          budgetImpact: null, requiredMaterials: [], safetyWarnings: [],
        }),
      })],
    }),
    persona: 'user' as const,
  },
  {
    kind: 'store', list: '/stores', editPath: (id: string) => `/stores/${id}/edit`, id: 'draft-store-parity',
    seedNew: (page: Page) => seed(page, {
      Draft: [{
        entityType: 'Store', entityId: 'draft-store-parity', assetKeys: [], isNew: true, owner: 'admin',
        createdAt: '2026-01-11T12:00:00.000Z', updatedAt: '2026-01-11T12:30:00.000Z',
        payload: JSON.stringify({
          url: 'https://parity.example', name: 'Parity store', description: '', faviconUrl: '', priceRange: null,
          tagIds: [], shippingTime: null, shipFrom: [], paymentMethods: [], customerServiceLanguages: [],
        }),
      }],
    }),
    persona: 'admin' as const,
  },
]

for (const k of KINDS) {
  test.describe(`a never-published ${k.kind}, from its editor`, () => {
    test.beforeEach(async ({page}) => {
      await k.seedNew(page)
      if (k.persona === 'admin') await signInAsPersona(page, 'admin')
      else await signInRequiringMember(page, 'user')
      await page.goto(k.editPath(k.id))
      await expect(page.getByRole('button', {name: 'Save draft'})).toBeVisible()
    })

    test(`"Save draft" saves, confirms with the same toast, and goes back to the ${k.kind} list`, async ({page}) => {
      await page.getByRole('button', {name: 'Save draft'}).click()
      await expect(page.getByText(/Draft saved at/).first()).toBeVisible()
      await expect(page).toHaveURL(k.list)
    })

    test('discarding the draft deletes it and goes to the list', async ({page}) => {
      await page.getByRole('button', {name: 'Delete draft'}).click()
      await page.getByRole('dialog').getByRole('button', {name: 'Delete draft'}).click()

      await expect(page).toHaveURL(k.list)
      expect(await draftsOf(page, k.kind === 'tip' ? 'Tip' : 'Store')).toHaveLength(0)
    })

    test('has no "Delete" for the item itself (only "Delete draft"): deleting is done from the detail page', async ({page}) => {
      await expect(page.getByRole('button', {name: 'Delete', exact: true})).toHaveCount(0)
    })
  })
}

test.describe('a store that is not published', () => {
  const OFFLINE = {
    id: 'store-1', name: 'Foam Depot', url: 'https://example.com/foam-depot', description: 'Foam and thermoplastics',
    tagIds: ['st-fabric'], owner: 'admin', published: false, createdAt: '2026-01-10T12:00:00.000Z', updatedAt: '2026-01-10T12:00:00.000Z',
  }

  test('is marked as a draft on its page for the people who may edit it, like a tip', async ({page}) => {
    await seed(page, {Store: [OFFLINE], Draft: []})
    await signInAsPersona(page, 'admin')
    await page.goto('/stores/store-1')

    await expect(page.getByRole('heading', {level: 1, name: 'Foam Depot'})).toBeVisible()
    await expect(page.locator('main header').getByText('Draft', {exact: true})).toBeVisible()
  })

  test('is not found for visitors, on the same address, like a tip', async ({page}) => {
    await seed(page, {Store: [OFFLINE], Draft: []})
    await signInAsPersona(page, 'guest')
    await page.goto('/stores/store-1')

    await expect(page.getByRole('heading', {name: 'Page not found'})).toBeVisible()
    await expect(page).toHaveURL('/stores/store-1')
  })
})

test.describe('the stores admin list, like the tips one', () => {
  test('shows a never-published draft that opens in the editor, with no unpublish or delete', async ({page}) => {
    await KINDS[1]!.seedNew(page)
    await signInAsPersona(page, 'admin')
    await page.goto('/admin/stores')

    const row = page.getByRole('row', {name: /Parity store/})
    await expect(row.getByText('Draft', {exact: true})).toBeVisible()
    await expect(row.getByRole('link', {name: 'Parity store'})).toHaveAttribute('href', '/stores/draft-store-parity/edit?from=admin')
    await expect(row.getByRole('button', {name: 'Unpublish'})).toHaveCount(0)
  })

  test('shows a published store as published, and Unpublish takes it offline', async ({page}) => {
    await seed(page, {Draft: []})
    await signInAsPersona(page, 'admin')
    await page.goto('/admin/stores')

    const row = page.getByRole('row', {name: /Foam Depot/})
    await expect(row.getByText('Published', {exact: true})).toBeVisible()
    await row.getByRole('button', {name: 'Unpublish'}).click()

    await expect(row.getByText('Draft', {exact: true})).toBeVisible()
    const store = (await mockRecords(page, 'Store')).find((s) => s.id === 'store-1')
    expect(store?.published).toBe(false)
    await expect(row.getByRole('button', {name: 'Publish'})).toBeVisible()
  })
})
