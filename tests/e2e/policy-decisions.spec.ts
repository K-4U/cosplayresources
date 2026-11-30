import {expect, test} from './fixtures/mock-mode'
import {openAs, seedBrowseData} from './helpers/browse'

/**
 * Behaviour the owner DECIDED on (2026-11-29) that the app does not do yet. Each test encodes the decision and is
 * parked with `test.fixme` until the app follows; remove the fixme when it does. They are also listed in
 * KNOWN_ISSUES.md. Nothing here changes app code.
 *
 *  1. Anything unpublished (a tip draft, a news item) looks like it does not exist to everyone who may not see it: 404.
 *  2. A member opening the edit page of something they do not own is sent to the 403 page.
 */

test.beforeEach(async ({page}) => {
  await seedBrowseData(page)
})

const NOT_FOUND = {level: 1, name: 'Page not found'} as const

test.describe('unpublished content answers 404, not a redirect and not the content', () => {
  for (const persona of ['guest', 'user2'] as const) {
    test(`a tip draft opened by URL is a 404 for ${persona}`, async ({page}) => {
      test.fixme(true, 'KNOWN BUG: the app redirects to the tips list instead of showing the 404 page (decision 2026-11-29: 404)')
      await openAs(page, persona, '/tips/tip-draft')

      await expect(page.getByRole('heading', NOT_FOUND)).toBeVisible()
      await expect(page.getByText('Draft text nobody should read yet.')).toHaveCount(0)
    })
  }

  for (const persona of ['guest', 'user2'] as const) {
    test(`an unpublished news item opened by URL is a 404 for ${persona}`, async ({page}) => {
      test.fixme(true, 'KNOWN BUG: the news detail page has no published check, so the item is readable by URL (decision 2026-11-29: 404)')
      await openAs(page, persona, '/news/news-unpublished')

      await expect(page.getByRole('heading', NOT_FOUND)).toBeVisible()
      await expect(page.getByText('Unannounced plans')).toHaveCount(0)
    })
  }

  test('a moderator can still open an unpublished news item (it is not deleted, just not public)', async ({page}) => {
    await openAs(page, 'moderator', '/news/news-unpublished')

    await expect(page.getByText('Unannounced plans', {exact: true}).last()).toBeVisible()
    await expect(page.getByText('Secret.')).toBeVisible()
  })
})

test.describe('editing something you do not own answers 403', () => {
  const targets = [
    {what: 'a tip', persona: 'user2', path: '/tips/tip-prime/edit'},
    {what: 'a store', persona: 'user2', path: '/stores/store-foam/edit'},
    {what: "someone else's profile", persona: 'user2', path: '/profile/%40cosplayer/edit'},
  ] as const
  for (const {what, persona, path} of targets) {
    test(`${persona} opening the edit page of ${what} is sent to /403`, async ({page}) => {
      test.fixme(true, 'KNOWN BUG: the route guard cannot see ownership, so the page redirects back instead of showing the 403 page (decision 2026-11-29: 403)')
      await openAs(page, persona, path)

      await expect(page).toHaveURL('/403')
    })
  }
})
