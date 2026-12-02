import {expect, test} from './fixtures/mock-mode'
import {signInAsPersona} from './helpers/personas'

test.describe('mock-mode stores and tips flows', () => {
  test('stores list loads and shows seeded store', async ({page}) => {
    await page.goto('/stores')

    await expect(page).toHaveURL('/stores')
    await expect(page.getByRole('heading', {name: 'Stores'})).toBeVisible()
    await expect(page.getByRole('link', {name: 'Foam Depot'})).toBeVisible()
  })

  test('store detail route opens and shows expected content', async ({page}) => {
    await page.goto('/stores/store-1')

    await expect(page).toHaveURL('/stores/store-1')
    await expect(page.getByRole('button', {name: 'Back to Stores'})).toBeVisible()
    await expect(page.getByText('Foam and thermoplastics')).toBeVisible()
    await expect(page.getByRole('link', {name: 'Visit example.com'})).toBeVisible()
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

    await expect(page).toHaveURL('/stores/store-1/edit')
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

    await expect(page).toHaveURL('/tips/tip-1')
    await expect(page.getByRole('button', {name: 'Back to Tips'})).toBeVisible()
    await expect(page.getByText('Use flexible primer in thin coats.')).toBeVisible()
    await expect(page.getByText('Required Materials')).toBeVisible()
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

    await expect(page).toHaveURL('/tips/tip-1/edit')
    // tip-1 is published: its changes autosave as a draft, so there is no "Save draft" button, only "Publish changes".
    await expect(page.getByRole('button', {name: 'Save Draft'})).toHaveCount(0)
    await expect(page.getByRole('button', {name: 'Publish changes'})).toBeVisible()
  })
})
