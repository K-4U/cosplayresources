import {expect, test} from './fixtures/mock-mode'

/**
 * A comment whose author's account is gone (no profile any more) stays, text and all, under "[deleted user]": no link, no
 * avatar. A comment whose author still has a profile keeps showing the name, and a failed profile lookup is never read as
 * "deleted".
 */
const stamp = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString()

test.beforeEach(async ({page}) => {
  await page.addInitScript(({comments}) => {
    const seed = window.__E2E_MOCK_SEED__ ?? {}
    window.__E2E_MOCK_SEED__ = {...seed, recordsByModel: {...seed.recordsByModel, Comment: comments as never}}
  }, {
    comments: [
      {id: 'c-gone-author', owner: 'mock-user-long-gone', content: 'Words that outlive their writer', tipId: 'tip-1', createdAt: stamp(60), updatedAt: stamp(60)},
      {id: 'c-known-author', owner: 'mock-user-editor', content: 'Words from someone who is still here', tipId: 'tip-1', createdAt: stamp(30), updatedAt: stamp(30)},
    ],
  })
})

test('a comment of a deleted account stays under [deleted user], one of a living account keeps its author', async ({page}) => {
  await page.goto('/tips/tip-1')
  await expect(page.getByRole('heading', {name: 'Comments (2)'})).toBeVisible()

  const gone = page.locator('.comment-body', {hasText: 'Words that outlive their writer'})
  await expect(gone).toBeVisible()
  await expect(gone.getByText('[deleted user]')).toBeVisible()
  // The date is a permalink to the comment itself; what must be missing is any link to a profile.
  await expect(gone.getByRole('link')).toHaveCount(1)
  await expect(gone.getByRole('link')).toHaveAttribute('href', '#comment-c-gone-author')

  const known = page.locator('.comment-body', {hasText: 'Words from someone who is still here'})
  await expect(known.getByText('[deleted user]')).toHaveCount(0)
  await expect(known.getByRole('link')).toHaveCount(2)
})
