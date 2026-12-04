import {expect, test} from './fixtures/mock-mode'
import {signInAsPersona, type Persona} from './helpers/personas'
import type {Page} from '@playwright/test'

/**
 * The site-wide search (/search, the app-bar field, the actions-dialog hand-off, the empty list filter).
 *
 * Mock data (src/testing/e2e-mock/state.ts): "foam" finds the tip "Prime EVA foam before painting" and the store
 * "Foam Depot"; "zzzz" finds nothing; profiles and news have no hits for these words. The mock follows the Lambda's
 * guards: guest 3-60 characters, signed in 2-100 (SEARCH_LIMITS in src/utils/search.ts). Staff (Admin, Moderator) also
 * get unpublished and deleted rows, with a badge.
 *
 * Flags (`forceSearchRateLimit`, `forceSearchFailure`) are wiped by a page load, so they are set AFTER the page is open
 * and the next search is started from the page itself (submit the form), never with `page.goto`.
 */

const TIP_TITLE = 'Prime EVA foam before painting'
const STORE_NAME = 'Foam Depot'

const searchBox = (page: Page) => page.getByRole('searchbox', {name: 'Search the site'})
const chipGroup = (page: Page) => page.getByRole('group', {name: 'Show results of one type'})
const chip = (page: Page, name: RegExp) => chipGroup(page).getByRole('button', {name})
const resultGroup = (page: Page, name: string) => page.getByRole('region', {name, exact: true})
// The summary exists twice: once for screen readers (role=status, sr-only) and once as the visible line after it.
const visibleSummary = (page: Page, text: string) => page.getByText(text, {exact: true}).last()
const announcedSummary = (page: Page, text: string) => page.getByRole('status').filter({hasText: text})
// vue-router writes a space in a query value as `+`, a hand-written URL as `%20`.
const queryUrl = (words: string) => new RegExp(`/search\\?q=${words.split(' ').join('(?:\\+|%20)')}$`)

async function openSearch(page: Page, persona: Persona, url = '/search') {
  await signInAsPersona(page, persona)
  await page.goto(url)
  await expect(searchBox(page)).toHaveCount(1)
}

/** Types in the field of the search page and presses Enter. */
async function submitSearch(page: Page, text: string) {
  await searchBox(page).fill(text)
  await searchBox(page).press('Enter')
}

const dialog = (page: Page) => page.getByRole('dialog', {name: 'Actions'})
const actionsField = (page: Page) => page.getByRole('combobox', {name: 'Search actions'})

async function openActionsDialog(page: Page, {fromField = false} = {}) {
  // A bare key is text while a field has focus (the login field right after a persona switch): wait for the page itself.
  // Ctrl/Cmd+K is not text, so from a field (the search page focuses its own) it works as it is.
  if (!fromField) await expect(page.locator('body')).toBeFocused()
  await page.keyboard.press('ControlOrMeta+k')
  await expect(dialog(page)).toBeVisible()
  await expect(actionsField(page)).toBeFocused()
}

test.describe('site search: submitting a search', () => {
  test('Enter in the field searches: the URL holds the words and tips and stores are listed in groups', async ({page}) => {
    await openSearch(page, 'user')
    await expect(page.getByText('What are you looking for?')).toBeVisible()

    await submitSearch(page, 'foam')

    await expect(page).toHaveURL(/\/search\?q=foam$/)
    await expect(visibleSummary(page, '2 results for “foam”')).toBeVisible()
    await expect(announcedSummary(page, '2 results for “foam”')).toHaveCount(1)

    // All, plus a chip for every type that HAS hits: profiles and news have none.
    await expect(chip(page, /^All\b/)).toBeVisible()
    await expect(chip(page, /^Tips\b/)).toBeVisible()
    await expect(chip(page, /^Stores\b/)).toBeVisible()
    await expect(chip(page, /^Profiles\b/)).toHaveCount(0)
    await expect(chip(page, /^News\b/)).toHaveCount(0)

    await expect(resultGroup(page, 'Tips').getByRole('link', {name: new RegExp(TIP_TITLE)})).toBeVisible()
    await expect(resultGroup(page, 'Stores').getByRole('link', {name: new RegExp(STORE_NAME)})).toBeVisible()
    await expect(resultGroup(page, 'Profiles')).toHaveCount(0)
    await expect(resultGroup(page, 'News')).toHaveCount(0)
  })

  test('the Search button submits too', async ({page}) => {
    await openSearch(page, 'user')
    await searchBox(page).fill('foam')
    await page.getByRole('button', {name: 'Search', exact: true}).click()

    await expect(page).toHaveURL(/\/search\?q=foam$/)
    await expect(visibleSummary(page, '2 results for “foam”')).toBeVisible()
  })

  test('typing alone does not search: nothing is asked until Enter', async ({page}) => {
    await openSearch(page, 'user')
    await searchBox(page).fill('foam')
    // Only proving that nothing happens: a short fixed wait is fine here (README).
    await page.waitForTimeout(500)

    await expect(page).toHaveURL(/\/search$/)
    await expect(page.getByText('What are you looking for?')).toBeVisible()
    await expect(resultGroup(page, 'Tips')).toHaveCount(0)
  })

  const hits: {group: string; link: string; url: RegExp; heading: string}[] = [
    {group: 'Tips', link: TIP_TITLE, url: /\/tips\/tip-1$/, heading: TIP_TITLE},
    {group: 'Stores', link: STORE_NAME, url: /\/stores\/store-1$/, heading: STORE_NAME},
  ]
  for (const hit of hits) {
    test(`clicking the ${hit.group.toLowerCase()} hit opens its detail page`, async ({page}) => {
      await openSearch(page, 'user', '/search?q=foam')
      await resultGroup(page, hit.group).getByRole('link', {name: new RegExp(hit.link)}).click()

      await expect(page).toHaveURL(hit.url)
      await expect(page.getByRole('heading', {level: 1, name: hit.heading})).toBeVisible()
    })
  }

  // The back button of a detail page leads to where the visitor came from: from a search that is the results, so it says so.
  const backs: {group: string; link: string; url: RegExp; query: string; listLabel: string}[] = [
    {group: 'Tips', link: TIP_TITLE, url: /\/tips\/tip-1$/, query: 'foam', listLabel: 'Back to Tips'},
    {group: 'Stores', link: STORE_NAME, url: /\/stores\/store-1$/, query: 'foam', listLabel: 'Back to Stores'},
    {group: 'News', link: 'Mock runtime enabled', url: /\/news\/news-1$/, query: 'runtime', listLabel: 'Back to News'},
  ]
  for (const back of backs) {
    test(`a ${back.group.toLowerCase()} hit opened from the results says "Back to results" and returns to them`, async ({page}) => {
      await openSearch(page, 'user', `/search?q=${back.query}`)
      await resultGroup(page, back.group).getByRole('link', {name: new RegExp(back.link)}).click()
      await expect(page).toHaveURL(back.url)

      const button = page.getByRole('button', {name: 'Back to results'}).or(page.getByRole('link', {name: 'Back to results'}))
      await expect(button).toBeVisible()
      await expect(page.getByText(back.listLabel, {exact: true})).toHaveCount(0)
      await button.click()

      await expect(page).toHaveURL(new RegExp(`/search\\?q=${back.query}$`))
      await expect(resultGroup(page, back.group).getByRole('link', {name: new RegExp(back.link)})).toBeVisible()
    })

    test(`a ${back.group.toLowerCase()} page opened directly still says "${back.listLabel}"`, async ({page}) => {
      await signInAsPersona(page, 'user')
      await page.goto(back.url.source.replace(/\\\//g, '/').replace('$', ''))

      await expect(page.getByText(back.listLabel, {exact: true}).first()).toBeVisible()
      await expect(page.getByText('Back to results')).toHaveCount(0)
    })
  }

  test('a store hit shows its price, shipping time and ship-from, a tip hit its skill level, time and budget', async ({page}) => {
    await openSearch(page, 'user', '/search?q=foam')

    const stores = resultGroup(page, 'Stores')
    for (const fact of ['Budget', 'Several days', 'Ships from: EU']) await expect(stores.getByText(fact, {exact: true})).toBeVisible()
    const tips = resultGroup(page, 'Tips')
    // The skill level pill has a screen-reader prefix ("Skill level: Easy"), so it is not matched whole.
    await expect(tips.getByText('Skill level: Easy')).toBeVisible()
    // A tip names its author (the nickname of the profile that owns it); a store shows its host, not an author.
    await expect(tips.getByText('By Admin', {exact: true})).toBeVisible()
    await expect(stores.getByText(/^By /)).toHaveCount(0)
    for (const fact of ['Under 1 hour', 'Cheap', '1 min read']) await expect(tips.getByText(fact, {exact: true})).toBeVisible()
  })

  test('the words that matched are marked in the excerpt, also when only the text holds them', async ({page}) => {
    await openSearch(page, 'user', '/search?q=foam')
    // The store: once in the title, once in the description. The tip: in the title and in its material list.
    await expect(resultGroup(page, 'Stores').locator('mark')).toHaveText(['Foam', 'Foam'])
    await expect(resultGroup(page, 'Tips').getByRole('link').locator('mark').first()).toHaveText('foam')

    // "primer" is in the tip text only (not its title): the excerpt is the passage with the word, the word marked.
    await submitSearch(page, 'primer')
    await expect(resultGroup(page, 'Tips').getByRole('link', {name: new RegExp(TIP_TITLE)})).toBeVisible()
    await expect(resultGroup(page, 'Tips').locator('mark').first()).toHaveText('primer')
  })

  test('a search that finds nothing offers to browse stores, tips and news', async ({page}) => {
    await openSearch(page, 'user', '/search?q=zzzz')

    await expect(page.getByText('Nothing found for “zzzz”')).toBeVisible()
    await expect(page.getByText('Check the spelling, or try fewer or different words.')).toBeVisible()
    await expect(chipGroup(page)).toHaveCount(0)
    await expect(resultGroup(page, 'Tips')).toHaveCount(0)
  })

  const browse: {link: string; url: RegExp; heading: string}[] = [
    {link: 'Browse Stores', url: /\/stores$/, heading: 'Stores'},
    {link: 'Browse Tips', url: /\/tips$/, heading: 'Tips & Tricks'},
    {link: 'Browse News', url: /\/news$/, heading: 'News'},
  ]
  for (const entry of browse) {
    test(`"${entry.link}" in the empty result leaves for that list`, async ({page}) => {
      await openSearch(page, 'user', '/search?q=zzzz')
      await page.getByRole('link', {name: entry.link}).click()

      await expect(page).toHaveURL(entry.url)
      await expect(page.getByRole('heading', {level: 1, name: entry.heading})).toBeVisible()
    })
  }
})

test.describe('site search: type chips', () => {
  test('picking the Stores chip keeps only the stores and the count follows; All brings everything back', async ({page}) => {
    await openSearch(page, 'user', '/search?q=foam')
    await expect(visibleSummary(page, '2 results for “foam”')).toBeVisible()

    await chip(page, /^Stores\b/).click()
    await expect(page).toHaveURL(/\/search\?q=foam&type=store$/)
    await expect(chip(page, /^Stores\b/)).toHaveAttribute('aria-pressed', 'true')
    await expect(chip(page, /^All\b/)).toHaveAttribute('aria-pressed', 'false')
    await expect(visibleSummary(page, '1 result for “foam”')).toBeVisible()
    await expect(resultGroup(page, 'Stores').getByRole('link', {name: new RegExp(STORE_NAME)})).toBeVisible()
    await expect(resultGroup(page, 'Tips')).toHaveCount(0)

    await chip(page, /^All\b/).click()
    await expect(page).toHaveURL(/\/search\?q=foam$/)
    await expect(chip(page, /^All\b/)).toHaveAttribute('aria-pressed', 'true')
    await expect(visibleSummary(page, '2 results for “foam”')).toBeVisible()
    await expect(resultGroup(page, 'Tips')).toBeVisible()
    await expect(resultGroup(page, 'Stores')).toBeVisible()
  })

  test('the Tips chip keeps only the tips', async ({page}) => {
    await openSearch(page, 'user', '/search?q=foam')
    await chip(page, /^Tips\b/).click()

    await expect(page).toHaveURL(/\/search\?q=foam&type=tip$/)
    await expect(resultGroup(page, 'Tips').getByRole('link', {name: new RegExp(TIP_TITLE)})).toBeVisible()
    await expect(resultGroup(page, 'Stores')).toHaveCount(0)
  })

  test('a link with ?type=store opens straight on the stores', async ({page}) => {
    await openSearch(page, 'user', '/search?q=foam&type=store')

    await expect(chip(page, /^Stores\b/)).toHaveAttribute('aria-pressed', 'true')
    await expect(visibleSummary(page, '1 result for “foam”')).toBeVisible()
    await expect(resultGroup(page, 'Stores')).toBeVisible()
    await expect(resultGroup(page, 'Tips')).toHaveCount(0)
  })

  test('an unknown ?type= value is ignored and everything is shown', async ({page}) => {
    await openSearch(page, 'user', '/search?q=foam&type=bogus')

    await expect(chip(page, /^All\b/)).toHaveAttribute('aria-pressed', 'true')
    await expect(visibleSummary(page, '2 results for “foam”')).toBeVisible()
    await expect(resultGroup(page, 'Tips')).toBeVisible()
    await expect(resultGroup(page, 'Stores')).toBeVisible()
  })

  test('a type without hits offers to show all types again', async ({page}) => {
    await openSearch(page, 'user', '/search?q=foam&type=news')

    await expect(page.getByText('No News found')).toBeVisible()
    await page.getByRole('button', {name: 'Show all types'}).click()

    await expect(page).toHaveURL(/\/search\?q=foam$/)
    await expect(resultGroup(page, 'Tips')).toBeVisible()
    await expect(resultGroup(page, 'Stores')).toBeVisible()
  })
})

test.describe('site search: too short, stale results, refusals', () => {
  test('a one-character search is refused with "Type a bit more" and lists nothing', async ({page}) => {
    await openSearch(page, 'user')
    await submitSearch(page, 'f')

    await expect(page).toHaveURL(/\/search\?q=f$/)
    await expect(page.getByText('Type a bit more')).toBeVisible()
    await expect(page.getByText('Type at least 2 characters to search.')).toBeVisible()
    await expect(chipGroup(page)).toHaveCount(0)
    await expect(resultGroup(page, 'Tips')).toHaveCount(0)
    await expect(resultGroup(page, 'Stores')).toHaveCount(0)
  })

  test('words typed after a search show "Press Enter to search" until Enter, then the cue is gone', async ({page}) => {
    await openSearch(page, 'user', '/search?q=foam')
    await expect(visibleSummary(page, '2 results for “foam”')).toBeVisible()
    await expect(page.getByText('Press Enter to search for', {exact: false})).toHaveCount(0)

    await searchBox(page).fill('foam eva')
    await expect(page.getByText('Press Enter to search for “foam eva”')).toBeVisible()
    // The results below are still those of the old words, and the URL has not moved.
    await expect(page).toHaveURL(/\/search\?q=foam$/)
    await expect(resultGroup(page, 'Stores')).toBeVisible()

    await searchBox(page).press('Enter')
    await expect(page).toHaveURL(queryUrl('foam eva'))
    await expect(visibleSummary(page, '1 result for “foam eva”')).toBeVisible()
    await expect(page.getByText('Press Enter to search for', {exact: false})).toHaveCount(0)
    await expect(resultGroup(page, 'Tips').getByRole('link', {name: new RegExp(TIP_TITLE)})).toBeVisible()
    await expect(resultGroup(page, 'Stores')).toHaveCount(0)
  })

  test('too many searches: a rate-limit message and a disabled retry button with a countdown', async ({page}) => {
    await openSearch(page, 'user', '/search?q=foam')
    await expect(visibleSummary(page, '2 results for “foam”')).toBeVisible()

    await page.evaluate(() => window.__E2E_MOCK__?.setFlags({forceSearchRateLimit: true}))
    await submitSearch(page, 'foam eva')

    await expect(page.getByText('That was a lot of searches')).toBeVisible()
    await expect(page.getByText(/Please wait a moment and try again, in about 30 seconds\./)).toBeVisible()
    const retry = page.getByRole('button', {name: /^Try again in \d+s$/})
    await expect(retry).toBeVisible()
    await expect(retry).toBeDisabled()
    await expect(resultGroup(page, 'Tips')).toHaveCount(0)
    await expect(chipGroup(page)).toHaveCount(0)
  })

  test('a failing search says so and "Try again" runs it again', async ({page}) => {
    await openSearch(page, 'user', '/search?q=foam')
    await expect(visibleSummary(page, '2 results for “foam”')).toBeVisible()

    await page.evaluate(() => window.__E2E_MOCK__?.setFlags({forceSearchFailure: true}))
    await submitSearch(page, 'foam eva')

    await expect(page.getByText('The search did not work')).toBeVisible()
    await expect(page.getByText('Something went wrong on our side. Try again in a moment.')).toBeVisible()
    await expect(resultGroup(page, 'Tips')).toHaveCount(0)

    await page.evaluate(() => window.__E2E_MOCK__?.setFlags({forceSearchFailure: false}))
    await page.getByRole('button', {name: 'Try again', exact: true}).click()

    await expect(page.getByText('The search did not work')).toHaveCount(0)
    await expect(visibleSummary(page, '1 result for “foam eva”')).toBeVisible()
    await expect(resultGroup(page, 'Tips').getByRole('link', {name: new RegExp(TIP_TITLE)})).toBeVisible()
  })
})

test.describe('site search: who may search and what they see', () => {
  // Guests use /search too (it is public), but with the smaller limits of SEARCH_LIMITS: 3 characters, members 2.
  test('a guest can search and finds the same hits', async ({page}) => {
    await openSearch(page, 'guest', '/search?q=foam')

    await expect(page).toHaveURL(/\/search\?q=foam$/)
    await expect(visibleSummary(page, '2 results for “foam”')).toBeVisible()
    await expect(resultGroup(page, 'Tips').getByRole('link', {name: new RegExp(TIP_TITLE)})).toBeVisible()
    await expect(resultGroup(page, 'Stores').getByRole('link', {name: new RegExp(STORE_NAME)})).toBeVisible()
  })

  const tiers: {persona: Persona; minimum: number; accepted: boolean}[] = [
    {persona: 'guest', minimum: 3, accepted: false},
    {persona: 'user', minimum: 2, accepted: true},
    {persona: 'user2', minimum: 2, accepted: true},
  ]
  for (const tier of tiers) {
    test(`a two-character search is ${tier.accepted ? 'accepted' : 'refused'} for ${tier.persona} (minimum ${tier.minimum})`, async ({page}) => {
      await openSearch(page, tier.persona)
      await expect(page.getByText(`Type at least ${tier.minimum} characters, then press Enter.`)).toBeVisible()
      await submitSearch(page, 'fo')
      await expect(page).toHaveURL(/\/search\?q=fo$/)

      if (tier.accepted) {
        await expect(resultGroup(page, 'Tips')).toBeVisible()
        await expect(page.getByText('Type a bit more')).toHaveCount(0)
      } else {
        await expect(page.getByText('Type a bit more')).toBeVisible()
        await expect(page.getByText(`Type at least ${tier.minimum} characters to search.`)).toBeVisible()
        await expect(resultGroup(page, 'Tips')).toHaveCount(0)
      }
    })
  }

  test('a guest search of exactly three characters (the guest minimum) is run, not refused', async ({page}) => {
    await openSearch(page, 'guest', '/search?q=eva')

    await expect(page.getByText('Type a bit more')).toHaveCount(0)
    await expect(resultGroup(page, 'Tips').getByRole('link', {name: new RegExp(TIP_TITLE)})).toBeVisible()
  })

  // Rows that are not live. The seed has none, so one unpublished tip and one deleted store are added next to the defaults.
  const OWNER = 'mock-user-admin'
  const STAFF_ROWS = {
    Tip: [
      {
        id: 'tip-1',
        title: TIP_TITLE,
        content: 'Use flexible primer in thin coats.',
        published: true,
        tagIds: ['tt-paint'],
        requiredMaterials: ['EVA foam', 'Flexible primer'],
        owner: OWNER,
        createdAt: '2026-03-01T10:00:00.000Z',
        updatedAt: '2026-03-01T10:00:00.000Z',
      },
      {
        id: 'tip-unpublished',
        title: 'Foam sealing draft',
        content: 'Not ready yet.',
        published: false,
        tagIds: ['tt-paint'],
        requiredMaterials: [],
        owner: OWNER,
        createdAt: '2026-03-02T10:00:00.000Z',
        updatedAt: '2026-03-02T10:00:00.000Z',
      },
    ],
    Store: [
      {
        id: 'store-1',
        name: STORE_NAME,
        url: 'https://example.com/foam-depot',
        description: 'Foam and thermoplastics',
        tagIds: ['st-fabric'],
        owner: OWNER,
        published: true,
        createdAt: '2026-03-01T10:00:00.000Z',
        updatedAt: '2026-03-01T10:00:00.000Z',
      },
      {
        id: 'store-deleted',
        name: 'Foam Outlet',
        url: 'https://example.com/foam-outlet',
        description: 'Closed foam shop',
        tagIds: ['st-fabric'],
        owner: OWNER,
        published: true,
        deletedAt: '2026-03-03T10:00:00.000Z',
        createdAt: '2026-03-01T10:00:00.000Z',
        updatedAt: '2026-03-03T10:00:00.000Z',
      },
    ],
  }

  async function seedStaffRows(page: Page) {
    await page.addInitScript((records: Record<string, unknown[]>) => {
      const seed = window.__E2E_MOCK_SEED__ ?? {}
      window.__E2E_MOCK_SEED__ = {...seed, recordsByModel: {...seed.recordsByModel, ...(records as never as Record<string, never>)}}
    }, STAFF_ROWS)
  }

  const nonStaff: Persona[] = ['guest', 'user', 'user2']
  for (const persona of nonStaff) {
    test(`${persona} does not see unpublished or deleted rows, and no status badges`, async ({page}) => {
      await seedStaffRows(page)
      await openSearch(page, persona, '/search?q=foam')

      await expect(visibleSummary(page, '2 results for “foam”')).toBeVisible()
      await expect(resultGroup(page, 'Tips').getByRole('link', {name: new RegExp(TIP_TITLE)})).toBeVisible()
      await expect(page.getByRole('link', {name: /Foam sealing draft/})).toHaveCount(0)
      await expect(page.getByRole('link', {name: /Foam Outlet/})).toHaveCount(0)
      await expect(page.getByText('Unpublished', {exact: true})).toHaveCount(0)
      await expect(page.getByText('Deleted', {exact: true})).toHaveCount(0)
    })
  }

  const staff: Persona[] = ['moderator', 'admin']
  for (const persona of staff) {
    test(`${persona} also sees the unpublished tip and the deleted store, each with its badge`, async ({page}) => {
      await seedStaffRows(page)
      await openSearch(page, persona, '/search?q=foam')

      await expect(visibleSummary(page, '4 results for “foam”')).toBeVisible()
      const draft = resultGroup(page, 'Tips').getByRole('link', {name: /Foam sealing draft/})
      await expect(draft).toBeVisible()
      await expect(draft.getByText('Unpublished', {exact: true})).toBeVisible()
      const outlet = resultGroup(page, 'Stores').getByRole('link', {name: /Foam Outlet/})
      await expect(outlet).toBeVisible()
      await expect(outlet.getByText('Deleted', {exact: true})).toBeVisible()
      // The live rows carry no badge.
      await expect(resultGroup(page, 'Tips').getByRole('link', {name: new RegExp(TIP_TITLE)}).getByText('Unpublished')).toHaveCount(0)
    })
  }
})

test.describe('site search: entry points', () => {
  test.describe('actions dialog', () => {
    test('Ctrl/Cmd+K, typing words, Enter: "Search everywhere for ..." opens the search page with them', async ({page}) => {
      await signInAsPersona(page, 'user')
      await openActionsDialog(page)

      await actionsField(page).fill('eva foam')
      await expect(page.getByRole('option', {name: /Search everywhere for “eva foam”/})).toBeVisible()
      await actionsField(page).press('Enter')

      await expect(page).toHaveURL(queryUrl('eva foam'))
      await expect(dialog(page)).toBeHidden()
      await expect(searchBox(page)).toHaveValue('eva foam')
      await expect(visibleSummary(page, '1 result for “eva foam”')).toBeVisible()
    })

    test('the row is not offered while the text is shorter than the minimum, which differs per tier', async ({page}) => {
      // Signed in: 2 characters are enough, 1 is not.
      await signInAsPersona(page, 'user')
      await openActionsDialog(page)
      await actionsField(page).fill('f')
      await expect(page.getByRole('option', {name: /Search everywhere for/})).toHaveCount(0)
      await actionsField(page).fill('fo')
      await expect(page.getByRole('option', {name: /Search everywhere for “fo”/})).toBeVisible()
    })

    test('a guest needs three characters before the row is offered', async ({page}) => {
      await signInAsPersona(page, 'guest')
      await page.goto('/')
      await openActionsDialog(page)
      await actionsField(page).fill('fo')
      await expect(page.getByRole('option', {name: /Search everywhere for/})).toHaveCount(0)
      await actionsField(page).fill('foa')
      await expect(page.getByRole('option', {name: /Search everywhere for “foa”/})).toBeVisible()
    })

    test('on the search page the dialog offers "Go to the search field", not "Search this list"', async ({page}) => {
      await openSearch(page, 'user', '/search?q=foam')
      await expect(searchBox(page)).toBeFocused()
      await openActionsDialog(page, {fromField: true})

      await expect(page.getByRole('option', {name: /Go to the search field/})).toBeVisible()
      await expect(page.getByRole('option', {name: /Search this list/})).toHaveCount(0)
    })

    test('on a list page the dialog offers "Search this list", not "Go to the search field"', async ({page}) => {
      await signInAsPersona(page, 'user')
      await page.goto('/stores')
      await expect(page.getByRole('textbox', {name: 'Search stores'})).toBeVisible()
      await openActionsDialog(page)

      await expect(page.getByRole('option', {name: /Search this list/})).toBeVisible()
      await expect(page.getByRole('option', {name: /Go to the search field/})).toHaveCount(0)
    })
  })

  test.describe('empty list filter', () => {
    const lists = [
      {path: '/stores', field: 'Search stores', visible: STORE_NAME},
      {path: '/tips', field: 'Search tips', visible: TIP_TITLE},
    ]
    for (const list of lists) {
      test(`a ${list.path} filter that matches nothing offers the site search for the same words`, async ({page}) => {
        await signInAsPersona(page, 'user')
        await page.goto(list.path)
        await page.getByRole('textbox', {name: list.field}).fill('zzzz')

        const handOff = page.getByRole('link', {name: 'Search everywhere for “zzzz”'})
        await expect(handOff).toBeVisible()
        await handOff.click()

        await expect(page).toHaveURL(/\/search\?q=zzzz$/)
        await expect(page.getByText('Nothing found for “zzzz”')).toBeVisible()
      })

      test(`${list.path} does not offer the hand-off while the filter still finds something`, async ({page}) => {
        await signInAsPersona(page, 'user')
        await page.goto(list.path)
        await expect(page.getByText(list.visible).first()).toBeVisible()
        await page.getByRole('textbox', {name: list.field}).fill('foam')

        await expect(page.getByText(list.visible).first()).toBeVisible()
        await expect(page.getByRole('link', {name: /Search everywhere for/})).toHaveCount(0)
      })
    }
  })

  test.describe('app bar below 1545px (a magnifier link)', () => {
    test.use({viewport: {width: 1280, height: 900}})

    const personas: Persona[] = ['guest', 'user']
    for (const persona of personas) {
      test(`${persona}: the magnifier link "Search" opens /search and there is no field in the bar`, async ({page}) => {
        await signInAsPersona(page, persona)
        await page.goto('/')
        await expect(searchBox(page)).toHaveCount(0)

        await page.getByRole('link', {name: 'Search', exact: true}).click()

        await expect(page).toHaveURL(/\/search$/)
        await expect(page.getByText('What are you looking for?')).toBeVisible()
      })
    }

    test('the bare / key opens the search page on a page without a filter of its own', async ({page}) => {
      await signInAsPersona(page, 'user')
      await expect(page.locator('body')).toBeFocused()
      await page.keyboard.press('/')

      await expect(page).toHaveURL(/\/search$/)
    })
  })

  test.describe('the search page itself', () => {
    test('has no search entry in the app bar below 1545px: the page field is the only one', async ({page}) => {
      await page.setViewportSize({width: 1280, height: 900})
      await openSearch(page, 'user')

      await expect(page.getByRole('banner').getByRole('link', {name: 'Search', exact: true})).toHaveCount(0)
      await expect(searchBox(page)).toHaveCount(1)
    })

    test('has no search field in the app bar from 1545px either, and it is back on other pages', async ({page}) => {
      await page.setViewportSize({width: 1600, height: 900})
      await openSearch(page, 'user', '/search?q=foam')

      await expect(page.getByRole('banner').getByRole('searchbox')).toHaveCount(0)
      await expect(searchBox(page)).toHaveCount(1)

      await page.getByRole('banner').getByRole('link', {name: 'Stores', exact: true}).click()
      await expect(page.getByRole('banner').getByRole('searchbox', {name: 'Search the site'})).toBeVisible()
    })
  })

  test.describe('app bar from 1545px (a field)', () => {
    test.use({viewport: {width: 1600, height: 900}})

    const personas: Persona[] = ['guest', 'user']
    for (const persona of personas) {
      test(`${persona}: typing in the app-bar field and pressing Enter opens /search with the words`, async ({page}) => {
        await signInAsPersona(page, persona)
        await page.goto('/')
        await expect(searchBox(page)).toHaveCount(1)
        // The field replaces the magnifier link.
        await expect(page.getByRole('link', {name: 'Search', exact: true})).toHaveCount(0)

        await searchBox(page).fill('foam')
        await searchBox(page).press('Enter')

        await expect(page).toHaveURL(/\/search\?q=foam$/)
        await expect(visibleSummary(page, '2 results for “foam”')).toBeVisible()
        await expect(resultGroup(page, 'Tips').getByRole('link', {name: new RegExp(TIP_TITLE)})).toBeVisible()
      })
    }
  })
})

/**
 * Things the seed does not hold: profile and news hits, a store favicon, the retry countdown, focus. The rows are
 * seeded before the page opens (`window.__E2E_MOCK_SEED__` replaces a whole model).
 */
test.describe('site search: profiles, news, favicons and the small behaviours', () => {
  type Rows = Record<string, unknown>[]

  async function seed(page: Page, records: Record<string, Rows>) {
    await page.addInitScript((added: Record<string, Rows>) => {
      const current = window.__E2E_MOCK_SEED__ ?? {}
      window.__E2E_MOCK_SEED__ = {...current, recordsByModel: {...current.recordsByModel, ...(added as never as Record<string, never>)}}
    }, records)
  }

  const STAMPS = {createdAt: '2026-03-01T10:00:00.000Z', updatedAt: '2026-03-01T10:00:00.000Z'}
  const profile = (userId: string, username: string, nickname: string, bio?: string) => ({userId, username, nickname, owner: userId, ...(bio ? {bio} : {}), ...STAMPS})
  const PROFILES = [
    profile('mock-user-admin', 'admin', 'Admin'),
    profile('mock-user-editor', 'cosplayer', 'Cosplayer', 'Sews armour and paints props'),
    profile('mock-user-other', 'maker2', 'Maker Two'),
  ]
  const news = (id: string, title: string, published: boolean) => ({
    id, title, summary: 'Dates for the spring conventions', content: 'Pack spare glue.', published, owner: 'mock-user-admin', ...STAMPS,
  })
  const NEWS_ROW = news('news-convention', 'Convention season guide', true)
  const NEWS_DRAFT = news('news-unpublished', 'Convention draft', false)

  test('a profile hit shows the nickname, the username and the matched words of the bio, and opens the profile', async ({page}) => {
    await seed(page, {Profile: PROFILES})
    await openSearch(page, 'user')
    await submitSearch(page, 'armour')

    const profiles = resultGroup(page, 'Profiles')
    await expect(profiles).toBeVisible()
    await expect(profiles.getByText('Cosplayer', {exact: true})).toBeVisible()
    await expect(profiles.getByText('cosplayer', {exact: true})).toBeVisible()
    await expect(profiles.locator('mark')).toHaveText('armour')
    await expect(resultGroup(page, 'Tips')).toHaveCount(0)
    await expect(chip(page, /^Profiles\b/)).toBeVisible()

    await profiles.getByRole('link').click()
    await expect(page).toHaveURL(/\/profile\/cosplayer$/)
  })

  test('a profile is found by its username too, not only by its bio', async ({page}) => {
    await openSearch(page, 'user')
    await submitSearch(page, 'maker2')

    await expect(resultGroup(page, 'Profiles').getByText('Maker Two', {exact: true})).toBeVisible()
  })

  test('a news hit shows its title with the matched words marked, and opens the article', async ({page}) => {
    await seed(page, {NewsItem: [NEWS_ROW]})
    await openSearch(page, 'user')
    await submitSearch(page, 'convention')

    const newsGroup = resultGroup(page, 'News')
    await expect(newsGroup).toBeVisible()
    await expect(newsGroup.getByRole('link', {name: /Convention season guide/})).toBeVisible()
    await expect(newsGroup.locator('mark').first()).toHaveText(/convention/i)

    await chip(page, /^News\b/).click()
    await expect(page).toHaveURL(/\/search\?q=convention&type=news$/)
    await expect(resultGroup(page, 'Profiles')).toHaveCount(0)

    await newsGroup.getByRole('link').click()
    await expect(page).toHaveURL(/\/news\/news-convention$/)
  })

  for (const persona of ['guest', 'user'] as Persona[]) {
    test(`${persona} does not find an unpublished news item, but does find the published one`, async ({page}) => {
      await seed(page, {NewsItem: [NEWS_ROW, NEWS_DRAFT]})
      await openSearch(page, persona)
      await submitSearch(page, 'convention')

      await expect(resultGroup(page, 'News').getByRole('link', {name: /Convention season guide/})).toBeVisible()
      await expect(page.getByText('Convention draft')).toHaveCount(0)
    })
  }

  test('admin finds the unpublished news item, with its badge', async ({page}) => {
    await seed(page, {NewsItem: [NEWS_ROW, NEWS_DRAFT]})
    await openSearch(page, 'admin')
    await submitSearch(page, 'convention')

    const row = resultGroup(page, 'News').getByRole('link', {name: /Convention draft/})
    await expect(row).toBeVisible()
    await expect(row.getByText('Unpublished', {exact: true})).toBeVisible()
  })

  test('a store hit shows the favicon of the store, and loads it (not a preview screenshot)', async ({page}) => {
    const FAVICON = 'https://favicon.test/foam-depot.png'
    // A 1x1 transparent PNG, served locally: the page never reaches a real host.
    const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
    await page.route(FAVICON, (route) => route.fulfill({status: 200, contentType: 'image/png', body: PIXEL}))
    await seed(page, {Store: [{
      id: 'store-1', name: STORE_NAME, url: 'https://example.com/foam-depot', description: 'Foam and thermoplastics', tagIds: ['st-fabric'],
      faviconUrl: FAVICON, screenshotKey: 'stores/foam-depot/preview.png', owner: 'mock-user-admin', published: true, ...STAMPS,
    }]})

    await openSearch(page, 'user')
    await submitSearch(page, 'foam')

    const image = resultGroup(page, 'Stores').getByRole('link', {name: new RegExp(STORE_NAME)}).locator('img')
    await expect(image).toHaveAttribute('src', FAVICON)
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(1)
    await expect(page.locator('img[src*="preview.png"]')).toHaveCount(0)
  })

  test('a store without a favicon shows its icon, not an empty frame', async ({page}) => {
    await openSearch(page, 'user', '/search?q=foam')

    await expect(resultGroup(page, 'Stores').getByRole('link', {name: new RegExp(STORE_NAME)}).locator('img')).toHaveCount(0)
  })

  test('the rate-limit countdown reaches zero: the button turns into "Try again" and runs the search', async ({page}) => {
    await page.clock.install()
    await openSearch(page, 'user', '/search?q=foam')
    await expect(visibleSummary(page, '2 results for “foam”')).toBeVisible()

    await page.evaluate(() => window.__E2E_MOCK__?.setFlags({forceSearchRateLimit: true}))
    await submitSearch(page, 'foam eva')
    await expect(page.getByRole('button', {name: /^Try again in \d+s$/})).toBeDisabled()

    // The limit is over by then: the next search is not refused.
    await page.evaluate(() => window.__E2E_MOCK__?.setFlags({forceSearchRateLimit: false}))
    await page.clock.runFor(31_000)

    const retry = page.getByRole('button', {name: 'Try again', exact: true})
    await expect(retry).toBeEnabled()
    await retry.click()
    await expect(visibleSummary(page, '1 result for “foam eva”')).toBeVisible()
    await expect(page.getByText('That was a lot of searches')).toHaveCount(0)
  })

  test('"Go to the search field" from the dialog closes it and leaves the cursor in the field', async ({page}) => {
    await openSearch(page, 'user', '/search?q=foam')
    // Leave the field first (its autofocus would hide a focus that never moved). Ctrl/Cmd+K works from anywhere.
    await searchBox(page).blur()
    await expect(searchBox(page)).not.toBeFocused()
    await openActionsDialog(page, {fromField: true})

    await page.getByRole('option', {name: /Go to the search field/}).click()

    await expect(dialog(page)).toHaveCount(0)
    await expect(searchBox(page)).toBeFocused()
  })
})
