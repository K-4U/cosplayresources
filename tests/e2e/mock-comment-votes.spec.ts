import {expect, test} from './fixtures/mock-mode'
import {commentBody, commentRecord, mockRecords, OTHER_TIP, OWNER, seed, seedTips} from './helpers/contributeTips'
import {signInAsPersona} from './helpers/personas'

test('a tip comment follows its author’s vote as it changes and is removed', async ({page}) => {
  const text = 'My experience with this technique'
  await seedTips(page, {
    Vote: [],
    Comment: [commentRecord({id: 'my-comment', tipId: OTHER_TIP.id, owner: OWNER.user, content: text})],
  })
  await signInAsPersona(page, 'user')
  await page.goto(`/tips/${OTHER_TIP.id}`)

  const comment = commentBody(page, text)
  await expect(comment).toBeVisible()
  await expect(comment.getByText('Worked for me!', {exact: true})).toHaveCount(0)
  await page.getByRole('button', {name: 'Worked for me! (0)'}).click()
  await expect(comment.getByText('Worked for me!', {exact: true})).toBeVisible()
  await page.getByRole('button', {name: "Didn't work (0)"}).click()
  await expect(comment.getByText("Didn't work", {exact: true})).toBeVisible()
  await expect(comment.getByText('Worked for me!', {exact: true})).toHaveCount(0)
  await page.getByRole('button', {name: "Didn't work (1)"}).click()
  await expect(comment.getByText("Didn't work", {exact: true})).toHaveCount(0)
})

for (const persona of ['user', 'admin'] as const) {
    test(`${persona} changes only their store vote and refreshes both comment badges`, async ({page}) => {
      const storeId = 'voted-store'
      const mine = 'My store review'
      const theirs = 'Another store review'
      const stamp = '2026-01-10T12:00:00.000Z'
      await seed(page, {
        Store: [{id: storeId, name: 'Voted Store', owner: OWNER.user2, published: true, url: 'https://example.com', createdAt: stamp, updatedAt: stamp}],
        Comment: [
          {id: 'mine', storeId, owner: OWNER[persona], content: mine, createdAt: stamp, updatedAt: stamp},
          {id: 'theirs', storeId, owner: OWNER.user2, content: theirs, createdAt: stamp, updatedAt: stamp},
        ],
        Vote: [{id: 'other-vote', storeId, owner: OWNER.user2, value: 1, createdAt: stamp, updatedAt: stamp}],
      })
      await signInAsPersona(page, persona)
      await page.goto(`/stores/${storeId}`)

      const ownComment = commentBody(page, mine)
      const otherComment = commentBody(page, theirs)
      await expect(otherComment.getByText('Recommended', {exact: true})).toBeVisible()
      await expect(ownComment.getByText('Recommended', {exact: true})).toHaveCount(0)
      await page.getByRole('button', {name: 'Recommended (1)'}).click()
      await expect(ownComment.getByText('Recommended', {exact: true})).toBeVisible()
      await expect(page.getByRole('button', {name: 'Recommended (2)'})).toHaveAttribute('aria-pressed', 'true')

      await page.getByRole('button', {name: 'Not recommended (0)'}).click()
      await expect(ownComment.getByText('Not recommended', {exact: true})).toBeVisible()
      await expect(otherComment.getByText('Recommended', {exact: true})).toBeVisible()
      await page.getByRole('button', {name: 'Not recommended (1)'}).click()
      await expect(ownComment.getByText('Not recommended', {exact: true})).toHaveCount(0)
      expect(await mockRecords(page, 'Vote')).toMatchObject([{id: 'other-vote', owner: OWNER.user2, value: 1}])
    })
}
