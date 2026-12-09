import type {Page} from '@playwright/test'
import {expect, test} from './fixtures/mock-mode'
import {signInAsPersona} from './helpers/personas'
import {clickCommentAction, hasCommentAction} from './helpers/contributeTips'

/**
 * Deleting a comment: it stays in the thread as [deleted] (also when nothing replies to it), the author and text are
 * wiped, moderators still see who wrote it and who deleted it, and the dialog speaks the member's language.
 * The mock `softDeleteComment` stands in for the Lambda; its audit rules are unit-tested in
 * amplify/modules/comments/functions/soft-delete-comment/src/softDelete.test.ts.
 */

const COSPLAYER = 'mock-user-editor' // persona `user`
const MAKER = 'mock-user-other' // persona `user2`
const stamp = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString()

const comment = (id: string, owner: string | null, content: string, extra: Record<string, unknown> = {}) => ({
  id, owner, content, tipId: 'tip-1', createdAt: stamp(60), updatedAt: stamp(60), ...extra,
})

const COMMENTS = [
  comment('c-own', COSPLAYER, 'Heat gun beats a hair dryer for EVA'),
  comment('c-maker', MAKER, 'I seal with two coats of Plasti Dip'),
  comment('c-parent', COSPLAYER, 'Does primer matter on foam?', {createdAt: stamp(50)}),
  comment('c-reply', MAKER, 'Yes, it stops the paint from cracking', {parentCommentId: 'c-parent', createdAt: stamp(40)}),
  comment('c-gone', null, '', {deleted: true, createdAt: stamp(30)}),
]

/** The audit row `softDeleteComment` wrote for `c-gone`, as the moderator views read it. */
const AUDIT = [{
  id: 'audit-gone', actorId: 'mock-user-moderator', actorName: 'moderator', entityType: 'Comment', entityId: 'c-gone',
  action: 'soft_delete', targetUserId: MAKER, entityPath: '/tips/tip-1#comment-c-gone', reason: 'Harassment',
  oldValue: 'An unkind remark about your sewing', createdAt: stamp(20), updatedAt: stamp(20),
}]

test.beforeEach(async ({page}) => {
  // Registered after the fixture's own init script; it replaces the models before the app starts.
  await page.addInitScript(({comments, audit}) => {
    const seed = window.__E2E_MOCK_SEED__ ?? {}
    window.__E2E_MOCK_SEED__ = {...seed, recordsByModel: {...seed.recordsByModel, Comment: comments as never, AuditLog: audit as never}}
  }, {comments: COMMENTS, audit: AUDIT})
})

async function openTip(page: Page, persona: 'guest' | 'user' | 'user2' | 'moderator' | 'admin') {
  await page.goto('/')
  await signInAsPersona(page, persona)
  await page.goto('/tips/tip-1')
  await expect(page.getByRole('heading', {name: /^Comments \(\d+\)$/})).toBeVisible()
}

/** A comment's card, found by its text (cards have no accessible landmark of their own). */
const card = (page: Page, text: string) => page.locator('.comment-body', {hasText: text}).first()

test.describe('comment deletion', () => {
  test('the author deletes their own comment: it stays as [deleted] and stops counting', async ({page}) => {
    await openTip(page, 'user')
    // 4 visible comments: c-gone is already deleted and does not count.
    await expect(page.getByRole('heading', {name: 'Comments (4)'})).toBeVisible()

    await clickCommentAction(card(page, 'Heat gun beats a hair dryer'), /^Delete/)
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('Delete this comment? This cannot be undone.')).toBeVisible()
    // The reason field is for moderators removing someone else's comment only.
    await expect(dialog.getByRole('textbox', {name: /Reason/})).toHaveCount(0)
    await dialog.getByRole('button', {name: 'Delete'}).click()

    await expect(page.getByText('Heat gun beats a hair dryer')).toHaveCount(0)
    await expect(page.getByRole('heading', {name: 'Comments (3)'})).toBeVisible()
    // Two deleted placeholders now: the old one and this one. Nothing replied to it, yet it is still in the list.
    await expect(page.getByText('[This comment was deleted]')).toHaveCount(2)
    await expect(page.getByText('Comment deleted')).toBeVisible()
  })

  test('deleting a comment keeps the replies under it readable', async ({page}) => {
    await openTip(page, 'user')
    await clickCommentAction(card(page, 'Does primer matter on foam?'), /^Delete/)
    await page.getByRole('dialog').getByRole('button', {name: 'Delete'}).click()

    await expect(page.getByText('Does primer matter on foam?')).toHaveCount(0)
    await expect(page.getByText('Yes, it stops the paint from cracking')).toBeVisible()
  })

  test('nobody else gets a Delete button: not another member, not a guest', async ({page}) => {
    await openTip(page, 'user2')
    expect(await hasCommentAction(card(page, 'Heat gun beats a hair dryer'), /^Delete/)).toBe(false)
    // ...but their own comment has one.
    expect(await hasCommentAction(card(page, 'I seal with two coats'), /^Delete/)).toBe(true)

    await openTip(page, 'guest')
    expect(await hasCommentAction(card(page, 'I seal with two coats'), /^Delete/)).toBe(false)
  })

  test('a deleted comment can no longer be edited, replied to or deleted again', async ({page}) => {
    await openTip(page, 'user')
    const gone = page.locator('.comment-body', {hasText: '[This comment was deleted]'}).first()
    await expect(gone.getByRole('button')).toHaveCount(0)
  })
})

test.describe('comment deletion: what moderators see', () => {
  test('a moderator removing someone else\'s comment can leave a reason, and still sees the author and original', async ({page}) => {
    await openTip(page, 'moderator')
    await clickCommentAction(card(page, 'I seal with two coats'), /^Delete/)

    const dialog = page.getByRole('dialog')
    await dialog.getByRole('textbox', {name: /Reason/}).fill('Spam link')
    await dialog.getByRole('button', {name: 'Delete'}).click()

    await expect(page.getByText('I seal with two coats')).toHaveCount(0)
    // Two deleted comments are on the page (the seeded one, with reason "Harassment", and this one): pick this one.
    const detail = page.getByRole('region', {name: 'Moderators only'}).filter({hasText: 'Reason: Spam link'})
    await expect(detail).toBeVisible()
    await expect(detail.getByRole('link', {name: 'Maker Two'})).toBeVisible()
    await expect(detail.getByText('Deleted by moderator moderator')).toBeVisible()

    // The original text stays folded away until asked for.
    await expect(page.getByText('I seal with two coats')).toHaveCount(0)
    await detail.getByRole('button', {name: 'Show original'}).click()
    await expect(detail.getByText('I seal with two coats')).toBeVisible()
  })

  test('an already deleted comment shows its record to moderators, and the delete is attributed to the moderator', async ({page}) => {
    await openTip(page, 'moderator')
    const detail = page.getByRole('region', {name: 'Moderators only'})
    await expect(detail.getByRole('link', {name: 'Maker Two'})).toBeVisible()
    await expect(detail.getByText('Deleted by moderator moderator')).toBeVisible()
    await expect(detail.getByText('Reason: Harassment')).toBeVisible()
  })

  test('members and guests see only the plain [deleted] marker, never who or why', async ({page}) => {
    for (const persona of ['user', 'user2', 'guest'] as const) {
      await openTip(page, persona)
      await expect(page.getByText('[This comment was deleted]')).toBeVisible()
      await expect(page.getByRole('region', {name: 'Moderators only'})).toHaveCount(0)
      await expect(page.getByText('Harassment')).toHaveCount(0)
      await expect(page.getByText('An unkind remark')).toHaveCount(0)
    }
  })

  test('moderators see the deleted comments of a member on their profile; members do not', async ({page}) => {
    await page.goto('/')
    await signInAsPersona(page, 'moderator')
    await page.goto('/profile/%40maker2')
    await page.getByRole('tab', {name: /Comments/}).click()
    const section = page.getByRole('region', {name: 'Deleted comments (moderators only)'})
    await expect(section).toBeVisible()
    await expect(section.getByText('An unkind remark about your sewing')).toBeVisible()
    await expect(section.getByText(/Deleted by moderator moderator/)).toBeVisible()
    await expect(section.getByText(/Reason: Harassment/)).toBeVisible()

    await signInAsPersona(page, 'user')
    await page.goto('/profile/%40maker2')
    await page.getByRole('tab', {name: /Comments/}).click()
    await expect(page.getByRole('heading', {name: 'Maker Two', level: 1})).toBeVisible()
    await expect(page.getByText('Deleted comments (moderators only)')).toHaveCount(0)
    await expect(page.getByText('An unkind remark about your sewing')).toHaveCount(0)
  })
})

test.describe('comment deletion: language', () => {
  test('a Dutch member gets the delete dialog and the marker in Dutch', async ({page}) => {
    // The member's saved language lives in their ModuleSettings row (the mock seeds English for everyone); the local
    // cache is what the app reads first at boot. Both are set, as the app itself would after the member chose Dutch.
    await page.addInitScript(({userId}) => {
      const settings = JSON.parse(localStorage.getItem('cosplay-module-settings') ?? '{}')
      settings.User = {...settings.User, language: 'nl'}
      localStorage.setItem('cosplay-module-settings', JSON.stringify(settings))

      const now = new Date().toISOString()
      const row = {userId, moduleKey: 'User', values: JSON.stringify({language: 'nl', hasSeenPreferencesHint: true}), owner: userId, createdAt: now, updatedAt: now}
      const seed = window.__E2E_MOCK_SEED__ ?? {}
      window.__E2E_MOCK_SEED__ = {...seed, recordsByModel: {...seed.recordsByModel, ModuleSettings: [row] as never}}
    }, {userId: COSPLAYER})

    await page.goto('/')
    await signInAsPersona(page, 'user')
    await page.goto('/tips/tip-1')
    await expect(page.getByRole('heading', {name: /^Reacties \(\d+\)$/})).toBeVisible()

    await clickCommentAction(card(page, 'Heat gun beats a hair dryer'), 'Verwijderen')
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('Deze reactie verwijderen? Dit kan niet ongedaan worden gemaakt.')).toBeVisible()
    await expect(dialog.getByText(/This comment|Delete this/)).toHaveCount(0)
    await dialog.getByRole('button', {name: 'Verwijderen'}).click()

    await expect(page.getByText('Reactie verwijderd')).toBeVisible()
    await expect(page.getByText('[Deze reactie is verwijderd]')).toHaveCount(2)
  })
})
