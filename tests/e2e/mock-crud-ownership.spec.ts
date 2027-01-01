import {expect, test} from './fixtures/mock-mode'
import {signInAsPersona} from './helpers/personas'
import {clickCommentAction} from './helpers/contributeTips'

test.describe('mock-mode CRUD and ownership behavior', () => {
  test('admin can create a store', async ({page}) => {
    await signInAsPersona(page, 'admin')
    await page.goto('/stores/add')

    await page.getByRole('textbox', {name: 'Website URL'}).fill('https://example.org')
    await page.getByRole('button', {name: 'Look Up'}).click()
    await expect(page.getByRole('textbox', {name: 'Store Name'})).toBeVisible()

    await page.getByRole('textbox', {name: 'Store Name'}).fill('Maker Supply Hub')
    await page.getByRole('option', {name: 'Fabric'}).click()
    await page.getByRole('option', {name: 'iDEAL'}).click()
    await page.getByRole('button', {name: /^Publish/}).click()
    await page.getByRole('dialog', {name: /Publish/}).getByRole('button', {name: 'Publish', exact: true}).click()

    await expect(page).toHaveURL(/\/stores\/[\w-]+$/)
    await expect(page.getByText('Maker Supply Hub').first()).toBeVisible()

    // "Another user cannot edit it" lives in journey-contribute-stores.spec.ts: a full page load (goto) wipes the
    // in-memory mock, so a store created here cannot be opened again by another persona this way.
  })

  test('a missing material can be added from the store form', async ({page}) => {
    await signInAsPersona(page, 'admin')
    await page.goto('/stores/add')

    await page.getByRole('textbox', {name: 'Website URL'}).fill('https://example.org')
    await page.getByRole('button', {name: 'Look Up'}).click()

    await page.getByRole('textbox', {name: 'Search or add'}).fill('Cosplay Armor')
    await page.getByText('Add “Cosplay Armor”').click()

    await expect(page.getByRole('option', {name: 'Cosplay Armor'})).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByText('1 selected')).toBeVisible()
  })

  test('picking a searched material keeps the ones the search hides', async ({page}) => {
    await signInAsPersona(page, 'admin')
    await page.goto('/stores/add')

    await page.getByRole('textbox', {name: 'Website URL'}).fill('https://example.org')
    await page.getByRole('button', {name: 'Look Up'}).click()

    const search = page.getByRole('textbox', {name: 'Search or add'})
    for (const name of ['3D printers', '3D printer nozzles']) {
      await search.fill(name)
      await page.getByText(`Add “${name}”`).click()
      await expect(page.getByRole('option', {name, exact: true})).toHaveAttribute('aria-selected', 'true')
    }

    await search.fill('fabric')
    await expect(page.getByRole('option', {name: '3D printers', exact: true})).toHaveCount(0)
    await page.getByRole('option', {name: 'Fabric', exact: true}).click()
    await expect(page.getByText('3 selected')).toBeVisible()

    // Deselecting a search result only drops that one.
    await search.fill('nozzles')
    await page.getByRole('option', {name: '3D printer nozzles', exact: true}).click()
    await expect(page.getByText('2 selected')).toBeVisible()

    await search.fill('')
    await expect(page.getByRole('option', {name: '3D printers', exact: true})).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('option', {name: 'Fabric', exact: true})).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('option', {name: '3D printer nozzles', exact: true})).toHaveAttribute('aria-selected', 'false')
  })

  test('admin can create a tip @smoke', async ({page}) => {
    await signInAsPersona(page, 'admin')
    await page.goto('/tips/add')

    await page.getByRole('button', {name: /Go straight to editor/}).click()
    await page.getByRole('textbox', {name: 'What problem are you solving?'}).fill('Seal foam edges cleanly')
    await page.getByRole('button', {name: 'Painting', exact: true}).click()
    await page.getByRole('radio', {name: 'Intermediate'}).check({force: true})
    await page.getByRole('textbox', {name: 'Content'}).fill('Use heat sealing first, then a thin filler pass.')
    await page.getByRole('button', {name: /^Publish/}).click()
    await page.getByRole('dialog', {name: /Publish/}).getByRole('button', {name: 'Publish', exact: true}).click()

    await expect(page).toHaveURL(/\/tips\/[\w-]+$/)
    await expect(page.getByText('Seal foam edges cleanly').first()).toBeVisible()

    // "Another user cannot edit it" lives in journey-contribute-tips.spec.ts (a full page load would wipe the mock).
  })

  test('comment author can create and edit own comment', async ({page}) => {
    const originalComment = `Owner comment ${Date.now()}`
    const updatedComment = `${originalComment} updated`

    await signInAsPersona(page, 'admin')
    await page.goto('/tips/tip-1')
    await page.getByRole('textbox', {name: 'Add your thoughts...'}).click()
    await page.getByRole('textbox', {name: 'Add your thoughts...'}).last().fill(originalComment)
    await page.getByRole('button', {name: 'Post Comment'}).click()
    await expect(page.getByText(originalComment)).toBeVisible()

    const ownCommentCard = page.locator('.comment-body', {hasText: originalComment}).first()
    await clickCommentAction(ownCommentCard, 'Edit')
    await page.getByRole('textbox', {name: 'Edit your comment…'}).fill(updatedComment)
    await page.getByRole('button', {name: 'Save'}).click()
    await expect(page.getByText(updatedComment).first()).toBeVisible()
  })

  test('profile social links update and persist for profile views', async ({page}) => {
    const instagramHandle = `admin_${Date.now()}`

    await signInAsPersona(page, 'admin')
    await page.goto('/profile/%40admin/edit')
    await page.getByRole('textbox', {name: 'Instagram'}).fill(instagramHandle)
    await page.getByRole('button', {name: 'Save Changes'}).click()

    await expect(page).toHaveURL(/\/profile\/(?:@|%40)admin$/)
    const expectedInstagramUrl = `https://instagram.com/${instagramHandle}`
    await expect(page.locator('a[aria-label="Instagram"]')).toHaveAttribute('href', expectedInstagramUrl)
  })

  test('other user cannot edit someone else profile', async ({page}) => {
    await signInAsPersona(page, 'user2')
    await page.goto('/profile/%40cosplayer/edit')

    // The route guard cannot see ownership, so the profile page itself turns a non-owner away (back to the profile
    // view); either way the edit form never opens.
    await expect(page).toHaveURL(/\/(403|profile\/(?:@|%40)cosplayer)$/)
    await expect(page.getByRole('button', {name: 'Save Changes'})).toHaveCount(0)
  })
})
