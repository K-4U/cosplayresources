import {expect, test} from './fixtures/mock-mode'
import {signInAsPersona} from './helpers/personas'

test.describe('mock-mode site metrics', () => {
  test('moderator sees the dashboard but not the storage page', async ({page}) => {
    await page.goto('/')
    await signInAsPersona(page, 'moderator')
    await page.goto('/admin/metrics')
    await expect(page.getByRole('heading', {name: 'Site metrics', level: 1})).toBeVisible()
    await expect(page.getByRole('heading', {name: 'Community'})).toBeVisible()
    await expect(page.getByRole('link', {name: 'Metrics Tip Alpha'})).toBeVisible()
    await expect(page.getByRole('link', {name: 'Storage usage'})).toHaveCount(0)
    await page.goto('/admin/metrics/storage')
    await expect(page).toHaveURL('/403')
  })

  test('admin opens storage and sees per member and per tip usage', async ({page}) => {
    await page.goto('/')
    await signInAsPersona(page, 'admin')
    await page.goto('/admin/metrics')
    await page.getByRole('link', {name: 'Storage usage'}).click()
    await expect(page).toHaveURL('/admin/metrics/storage')
    await expect(page.getByText('50.0 MB').first()).toBeVisible()
    await expect(page.getByText('Storage Heavy Member').first()).toBeVisible()
    await expect(page.getByRole('link', {name: 'Metrics Tip Alpha'}).first()).toBeVisible()
  })

  test('the /admin hub opens with metric tiles; storage tile is admin only', async ({page}) => {
    await page.goto('/')
    await signInAsPersona(page, 'moderator')
    await page.goto('/admin')
    await expect(page.getByTestId('admin-tile-members')).not.toHaveText('…')
    await expect(page.getByTestId('admin-tile-views')).not.toHaveText('…')
    await expect(page.getByTestId('admin-tile-storage')).toHaveCount(0)
    await signInAsPersona(page, 'admin')
    await page.goto('/admin')
    await expect(page.getByTestId('admin-tile-storage')).toContainText('MB')
  })

  test('guest and member are sent away', async ({page}) => {
    await page.goto('/')
    await signInAsPersona(page, 'user')
    await page.goto('/admin/metrics')
    await expect(page).toHaveURL('/403')
  })
})
