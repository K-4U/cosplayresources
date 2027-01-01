import {expect, test} from './fixtures/mock-mode'
import {signInAsPersona} from './helpers/personas'

test.describe('mock-mode stores and tips flows', () => {
  test('stores list loads and shows seeded store', async ({page}) => {
    await page.goto('/stores')

    await expect(page).toHaveURL('/stores')
    await expect(page.getByRole('heading', {name: 'Stores', exact: true})).toBeVisible()
    await expect(page.getByRole('link', {name: 'Foam Depot'})).toBeVisible()
  })

  test('a tip shows its reading time on the list card and on its detail page', async ({page}) => {
    await page.goto('/tips')
    await expect(page.getByRole('link', {name: /Prime EVA foam/}).getByText('1 min read')).toBeVisible()

    await page.goto('/tips/tip-1')
    await expect(page.getByText('1 min read')).toBeVisible()
  })

  test('store detail route opens and shows expected content', async ({page}) => {
    await page.goto('/stores/foam-depot')

    await expect(page).toHaveURL('/stores/foam-depot')
    await expect(page.getByRole('button', {name: 'Back to Stores'})).toBeVisible()
    await expect(page.getByText('Foam and thermoplastics')).toBeVisible()
    await expect(page.getByRole('link', {name: 'Visit example.com'})).toBeVisible()
  })

  test('a link by id lands on the slug URL', async ({page}) => {
    await page.goto('/stores/store-1')
    await expect(page).toHaveURL('/stores/foam-depot')
    await expect(page.getByText('Foam and thermoplastics')).toBeVisible()

    await page.goto('/tips/tip-1')
    await expect(page).toHaveURL('/tips/prime-eva-foam-before-painting')
  })

  test('store add route redirects guest to login', async ({page}) => {
    await signInAsPersona(page, 'guest')
    await page.goto('/stores/add')
    await expect(page).toHaveURL(/\/login\?redirect=\/stores\/add/)
  })

  test('store add route loads for signed-in admin', async ({page}) => {
    await signInAsPersona(page, 'admin')
    await page.goto('/stores/add')

    await expect(page).toHaveURL('/stores/add')
    await expect(page.getByRole('textbox', {name: 'Website URL'})).toBeVisible()
    await expect(page.getByRole('button', {name: 'Look Up'})).toBeVisible()
  })

  test('store edit route blocks signed user', async ({page}) => {
    await signInAsPersona(page, 'user')
    await page.goto('/stores/store-1/edit')
    // Turned away: either the 403 page or back to the store; never the editor.
    await expect(page).toHaveURL(/\/(403|stores\/store-1)$/)
    await expect(page.getByRole('textbox', {name: 'Store Name'})).toHaveCount(0)
  })

  test('store edit route loads for admin', async ({page}) => {
    await signInAsPersona(page, 'admin')
    await page.goto('/stores/store-1/edit')

    await expect(page).toHaveURL('/stores/foam-depot/edit')
    await expect(page.getByRole('textbox', {name: 'Store Name'})).toHaveValue('Foam Depot')
  })

  test('tips list loads and shows seeded tip', async ({page}) => {
    await page.goto('/tips')

    await expect(page).toHaveURL('/tips')
    await expect(page.getByRole('heading', {name: 'Tips & Tricks'})).toBeVisible()
    await expect(page.getByRole('link', {name: 'Prime EVA foam before painting'})).toBeVisible()
  })

  test('tip detail route opens', async ({page}) => {
    await page.goto('/tips/tip-1')

    await expect(page).toHaveURL('/tips/prime-eva-foam-before-painting')
    await expect(page.getByRole('button', {name: 'Back to Tips'})).toBeVisible()
    await expect(page.getByText('Use flexible primer in thin coats.')).toBeVisible()
    await expect(page.getByText('Required Materials')).toBeVisible()
  })

  test('a tip says it is not checked and links to the terms', async ({page}) => {
    await page.goto('/tips/tip-1')

    await expect(page.getByText('not checked by anyone here')).toBeVisible()
    await page.getByRole('main').getByRole('link', {name: 'Read the terms'}).click()
    await expect(page).toHaveURL('/terms')
  })

  test('an image linked from another site loads only after a click, an uploaded one loads at once', async ({page}) => {
    const requested: string[] = []
    page.on('request', (request) => requested.push(request.url()))
    await page.addInitScript(() => {
      const seed = window.__E2E_MOCK_SEED__ ?? {}
      const tip = {
        id: 'tip-images', title: 'Tip with pictures', published: true, owner: 'mock-user-admin', tagIds: ['tt-paint'], requiredMaterials: [],
        content: '![far away](https://images.example.test/far.png)\n\n![at home](/own-image.png)',
        createdAt: '2026-03-01T10:00:00.000Z', updatedAt: '2026-03-01T10:00:00.000Z',
      }
      window.__E2E_MOCK_SEED__ = {...seed, recordsByModel: {...seed.recordsByModel, Tip: [tip as never]}}
    })

    await page.goto('/tips/tip-images')
    const main = page.getByRole('main')
    await expect(main.getByText('This image is on images.example.test')).toBeVisible()
    await expect(main.getByRole('img', {name: 'far away'})).toHaveCount(0)
    expect(requested.filter(url => url.includes('images.example.test'))).toEqual([])

    await main.getByRole('button', {name: /Load image from images.example.test/}).click()
    await expect(main.getByRole('img', {name: 'far away'})).toHaveAttribute('src', 'https://images.example.test/far.png')
  })

  test('tip add route access for guest', async ({page}) => {
    await signInAsPersona(page, 'guest')
    await page.goto('/tips/add')

    const currentUrl = page.url()
    expect(
      currentUrl.endsWith('/tips/add')
      || currentUrl.includes('/login?redirect=/tips/add'),
    ).toBeTruthy()
  })

  test('tip add route loads for signed-in admin', async ({page}) => {
    await signInAsPersona(page, 'admin')
    await page.goto('/tips/add')

    await expect(page).toHaveURL('/tips/add')
    await expect(page.getByText('Go straight to editor')).toBeVisible()
  })

  test('tip edit route blocks signed user', async ({page}) => {
    await signInAsPersona(page, 'user')
    await page.goto('/tips/tip-1/edit')
    // Turned away: either the 403 page or back to the tip; never the editor.
    await expect(page).toHaveURL(/\/(403|tips\/tip-1)$/)
    await expect(page.getByRole('button', {name: /^Publish/})).toHaveCount(0)
    await expect(page.getByRole('button', {name: 'Save Draft'})).toHaveCount(0)
  })

  test('tip edit route loads for admin', async ({page}) => {
    await signInAsPersona(page, 'admin')
    await page.goto('/tips/tip-1/edit')

    await expect(page).toHaveURL('/tips/prime-eva-foam-before-painting/edit')
    // tip-1 is published: its changes autosave as a draft, so there is no "Save draft" button, only "Publish changes".
    await expect(page.getByRole('button', {name: 'Save Draft'})).toHaveCount(0)
    await expect(page.getByRole('button', {name: 'Publish changes'})).toBeVisible()
  })

  // Three cards per row beside the filter panel, at every width from lg up (never four, also not from xl).
  for (const width of [1200, 1600, 2300]) {
    for (const list of [{path: '/stores', model: 'Store'}, {path: '/tips', model: 'Tip'}]) {
      test(`${list.path} shows three cards per row at ${width}px`, async ({page}) => {
        await page.setViewportSize({width, height: 1000})
        const base = list.model === 'Store'
          ? {url: 'https://example.com/shop', description: 'A shop', tagIds: ['st-fabric']}
          : {content: 'Some text.', tagIds: ['tt-paint'], requiredMaterials: []}
        const rows = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo'].map((name, index) => ({
          ...base,
          id: `grid-${index}`,
          [list.model === 'Store' ? 'name' : 'title']: `${name} item`,
          published: true,
          owner: 'mock-user-admin',
          createdAt: '2026-03-01T10:00:00.000Z',
          updatedAt: '2026-03-01T10:00:00.000Z',
        }))
        await page.addInitScript(({model, records}) => {
          const seed = window.__E2E_MOCK_SEED__ ?? {}
          window.__E2E_MOCK_SEED__ = {...seed, recordsByModel: {...seed.recordsByModel, [model]: records as never}}
        }, {model: list.model, records: rows})

        await page.goto(list.path)
        const tops: number[] = []
        for (const name of ['Alpha', 'Bravo', 'Charlie', 'Delta']) {
          const card = page.getByRole('link', {name: new RegExp(`${name} item`)}).first()
          await expect(card).toBeVisible()
          tops.push(Math.round((await card.boundingBox())!.y))
        }
        expect(tops[1], 'Bravo is beside Alpha').toBe(tops[0])
        expect(tops[2], 'Charlie is beside Alpha').toBe(tops[0])
        expect(tops[3], 'Delta starts the second row').toBeGreaterThan(tops[0]!)
      })
    }
  }
})
