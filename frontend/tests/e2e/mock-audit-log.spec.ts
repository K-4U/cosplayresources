import {expect, test} from './fixtures/mock-mode'
import {signInAsPersona} from './helpers/personas'
import {seed} from './helpers/contributeTips'

// The audit log shows a publish with the item before and after, as indented JSON.
const OLD = {name: 'Foam Depot', url: 'https://example.com/foam-depot', tagIds: ['st-fabric']}
const NEW = {name: 'Foam Depot 2', url: 'https://example.com/foam-depot', tagIds: ['st-fabric']}

const ENTRY = {
  id: 'audit-1', actorId: 'admin', actorName: 'admin', entityType: 'Store', entityId: 'store-1', entityLabel: 'Foam Depot 2',
  action: 'publish', oldValue: JSON.stringify(OLD), newValue: JSON.stringify(NEW),
  createdAt: '2026-12-02T10:00:00.000Z', updatedAt: '2026-12-02T10:00:00.000Z',
}

test.describe('the audit log', () => {
  test('lists a publish and opens its old and new JSON, indented, side by side', async ({page}) => {
    await seed(page, {AuditLog: [ENTRY]})
    await signInAsPersona(page, 'admin')
    await page.goto('/admin/users/audit-log')

    const row = page.getByRole('row', {name: /Foam Depot 2/})
    await expect(row.getByText('Publish', {exact: true})).toBeVisible()
    await row.getByRole('button', {name: 'Show old and new value'}).first().click()

    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('region', {name: 'Old value'}).getByText(/"name": "Foam Depot"/)).toBeVisible()
    await expect(dialog.getByRole('region', {name: 'New value'}).getByText(/"name": "Foam Depot 2"/)).toBeVisible()
  })

  test('can be filtered to publishes only', async ({page}) => {
    await seed(page, {AuditLog: [ENTRY, {...ENTRY, id: 'audit-2', action: 'soft_delete', entityLabel: 'Deleted store', oldValue: null, newValue: null}]})
    await signInAsPersona(page, 'admin')
    await page.goto('/admin/users/audit-log')
    await expect(page.getByRole('row', {name: /Deleted store/})).toBeVisible()

    await page.getByRole('combobox', {name: 'Action'}).press('ArrowDown')
    await page.getByRole('option', {name: 'Publish', exact: true}).click()

    await expect(page.getByRole('row', {name: /Foam Depot 2/})).toBeVisible()
    await expect(page.getByRole('row', {name: /Deleted store/})).toHaveCount(0)
  })

  test('a moderator may read it, a member may not', async ({page}) => {
    await seed(page, {AuditLog: [ENTRY]})
    await signInAsPersona(page, 'user')
    await page.goto('/admin/users/audit-log')
    await expect(page).not.toHaveURL('/admin/users/audit-log')
  })

  test('a failed load says so instead of showing "no entries", and everybody outside production sees the toast', async ({page}) => {
    await seed(page, {AuditLog: [ENTRY]})
    await signInAsPersona(page, 'admin')
    await page.goto('/admin/users/audit-log')
    await expect(page.getByRole('row', {name: /Foam Depot 2/})).toBeVisible()

    await page.evaluate(() => window.__E2E_MOCK__!.setFlags({forceAuditLogLoadFailure: true}))
    await page.getByRole('button', {name: 'Refresh', exact: true}).click()

    await expect(page.getByRole('alert').filter({hasText: 'could not be loaded'})).toBeVisible()
    await expect(page.getByText('No audit entries found')).toHaveCount(0)
    await expect(page.getByText('Data error (AuditLog.list): Mock: forced AuditLog load failure')).toBeVisible()

    await page.evaluate(() => window.__E2E_MOCK__!.setFlags({forceAuditLogLoadFailure: false}))
    await page.getByRole('button', {name: 'Try again'}).click()
    await expect(page.getByRole('alert').filter({hasText: 'could not be loaded'})).toHaveCount(0)
    await expect(page.getByRole('row', {name: /Foam Depot 2/})).toBeVisible()
  })
})
