import type {Locator, Page} from '@playwright/test'
import {expect, test} from './fixtures/mock-mode'
import {openAs, seedBrowseData} from './helpers/browse'

/**
 * Journey: BROWSE & READ. What a visitor (guest or signed in) sees and reads: home, tips, stores, news, navigation.
 * Seed data: helpers/browse.ts. Every test asserts an outcome the visitor cares about, not just that a page exists.
 */

const TIP = {
  prime: 'Prime EVA foam before painting',
  worbla: 'Sculpt Worbla armour details',
  wig: 'Style a lace front wig',
  wigpaint: 'Weather a wig with acrylic paint',
  draft: 'Secret unfinished tip',
}
const STORE = {
  foam: 'Foam Depot',
  wigs: 'Wig Wonders',
  fabric: 'Fabric Fiesta',
  planet: 'Craft Foam Planet',
}
const NEWS = {
  convention: 'Convention season guide',
  community: 'Community meetup recap',
  redesign: 'Site redesign launched',
  unpublished: 'Unannounced plans',
}

test.beforeEach(async ({page}) => {
  await seedBrowseData(page)
})

/** The cards of a list page (one link per card), in display order, reduced to the known titles they contain. */
async function listedTitles(results: Locator, known: string[]): Promise<string[]> {
  const texts = (await results.getByRole('link').evaluateAll((links) => links.map((link) => link.textContent ?? '')))
    .filter((text) => text.trim() !== '' && text.trim() !== 'Visit store') // the external "Visit store" button inside a store card
    .filter((text) => !text.trim().startsWith('Search everywhere for')) // the empty state's link to the site search
  return texts.map((text) => known.find((title) => text.includes(title)) ?? `?? ${text.slice(0, 40)}`)
}

const tipResults = (page: Page) => page.getByRole('region', {name: 'Tip results'})
const storeResults = (page: Page) => page.getByRole('region', {name: 'Store results'})

async function expectTipList(page: Page, titles: string[]) {
  await expect.poll(() => listedTitles(tipResults(page), Object.values(TIP)), {message: 'tips shown'}).toEqual(titles)
}

async function expectStoreList(page: Page, titles: string[]) {
  await expect.poll(() => listedTitles(storeResults(page), Object.values(STORE)), {message: 'stores shown'}).toEqual(titles)
}

/** Ticks (or unticks) one option of the filter panel by clicking its label, like a visitor does. */
async function toggleFilter(page: Page, panel: 'Filter tips' | 'Filter stores', option: string) {
  await page.getByRole('complementary', {name: panel}).getByText(option, {exact: true}).click()
}

async function chooseSort(page: Page, option: string) {
  await page.getByRole('combobox', {name: 'Sort by'}).press('ArrowDown')
  await page.getByRole('option', {name: option}).click()
}

// Newest first (the default sort). The draft is never part of the public list.
const TIPS_NEWEST_FIRST = [TIP.wigpaint, TIP.wig, TIP.worbla, TIP.prime]
const STORES_NEWEST_FIRST = [STORE.planet, STORE.fabric, STORE.wigs, STORE.foam]

// ─────────────────────────────────────────────────────────────── Home

test.describe('home: entry points', () => {
  test.describe('guest', () => {
    const entries = [
      {link: 'Explore Stores', url: '/stores', heading: 'Stores'},
      {link: 'Get Tips', url: '/tips', heading: 'Tips & Tricks'},
      {link: 'All stores', url: '/stores', heading: 'Stores'},
      {link: 'All tips', url: '/tips', heading: 'Tips & Tricks'},
    ]

    for (const entry of entries) {
      test(`"${entry.link}" leads to ${entry.url}`, async ({page}) => {
        await page.goto('/')
        await expect(page.getByRole('heading', {level: 1, name: /cosplay$/})).toBeVisible()

        await page.getByRole('link', {name: entry.link, exact: true}).click()

        await expect(page).toHaveURL(entry.url)
        await expect(page.getByRole('heading', {level: 1, name: entry.heading, exact: true})).toBeVisible()
      })
    }

    for (const [random, headline] of [[0, 'Elevate your cosplay'], [0.99, 'From idea to cosplay']] as const) {
      test(`the headline can be "${headline}"`, async ({page}) => {
        await page.addInitScript((value) => { Math.random = () => value }, random)
        await page.goto('/')

        await expect(page.getByRole('heading', {level: 1, name: headline, exact: true})).toBeVisible()
      })
    }

    test('shows the three newest stores and tips, never a draft', async ({page}) => {
      await page.goto('/')

      const stores = page.getByRole('region', {name: 'New stores'})
      const tips = page.getByRole('region', {name: 'New tips'})
      await expect(stores.getByRole('heading', {level: 3})).toHaveText([STORE.planet, STORE.fabric, STORE.wigs])
      await expect(tips.getByRole('heading', {level: 3})).toHaveText([TIP.wigpaint, TIP.wig, TIP.worbla])
      await tips.getByRole('link', {name: new RegExp(TIP.wig)}).click()
      await expect(page.getByRole('heading', {level: 1, name: TIP.wig})).toBeVisible()
    })

    test('shows the newest news item while it is recent', async ({page}) => {
      await page.clock.setFixedTime('2026-04-01T10:00:00.000Z')
      await page.goto('/')

      const news = page.getByRole('region', {name: 'Latest news'})
      await expect(news.getByRole('link', {name: 'All news', exact: true})).toHaveAttribute('href', '/news')
      await news.getByRole('link', {name: new RegExp(NEWS.redesign)}).click()
      await expect(page).toHaveURL('/news/news-redesign')
      await expect(page.getByText('Everything got warmer.')).toBeVisible()
    })

    test('leaves out news older than 90 days', async ({page}) => {
      await page.clock.setFixedTime('2026-06-20T10:00:00.000Z')
      await page.goto('/')

      await expect(page.getByRole('heading', {name: STORE.planet})).toBeVisible()
      await expect(page.getByRole('region', {name: 'Latest news'})).toHaveCount(0)
    })

    test('sections without items are left out', async ({page}) => {
      await seedBrowseData(page, {Store: [], Tip: [], NewsItem: []})
      await page.goto('/')

      await expect(page.getByRole('region', {name: 'Join in'})).toBeVisible()
      for (const name of ['New stores', 'New tips', 'Latest news']) {
        await expect(page.getByRole('region', {name})).toHaveCount(0)
      }
    })

    test('the search field opens the results', async ({page}) => {
      await page.goto('/')

      await page.getByRole('main').getByRole('searchbox').fill('worbla')
      await page.getByRole('main').getByRole('searchbox').press('Enter')

      await expect(page).toHaveURL('/search?q=worbla')
      await expect(page.getByRole('heading', {level: 1, name: 'Search', exact: true})).toBeVisible()
      await expect(page.getByRole('link', {name: new RegExp(`${TIP.worbla} By`)})).toBeVisible()
    })

    test('"I have an invite" leads to the sign-up page', async ({page}) => {
      await page.goto('/')

      await page.getByRole('region', {name: 'Join in'}).getByRole('link', {name: 'I have an invite'}).click()
      await expect(page).toHaveURL('/signup')
    })

    test('guest landing page offers no signed-in dashboard', async ({page}) => {
      await page.goto('/')

      await expect(page.getByRole('heading', {level: 1, name: /cosplay$/})).toBeVisible()
      await expect(page.getByRole('heading', {name: 'Welcome back!'})).toHaveCount(0)
      await expect(page.getByRole('heading', {name: 'Recent Tips'})).toHaveCount(0)
    })
  })

  test.describe('signed in', () => {
    test('lists the newest stores, tips and comments, never a draft', async ({page}) => {
      await openAs(page, 'user', '/')

      await expect(page.getByRole('heading', {level: 1, name: 'Welcome back!'})).toBeVisible()
      await expect(page.getByRole('region', {name: 'New stores'}).getByRole('heading', {level: 3})).toHaveText([STORE.planet, STORE.fabric, STORE.wigs])
      await expect(page.getByRole('region', {name: 'New tips'}).getByRole('heading', {level: 3})).toHaveText([TIP.wigpaint, TIP.wig, TIP.worbla])
      await expect(page.getByRole('region', {name: 'New comments'}).getByRole('link').first()).toContainText('Love the new colours')
      await expect(page.getByRole('region', {name: 'Join in'})).toHaveCount(0)
    })

    for (const entry of [
      {link: 'All stores', url: '/stores', heading: 'Stores'},
      {link: 'All tips', url: '/tips', heading: 'Tips & Tricks'},
    ]) {
      test(`"${entry.link}" on the home page leads to ${entry.url}`, async ({page}) => {
        await openAs(page, 'user', '/')

        await page.getByRole('link', {name: entry.link, exact: true}).click()

        await expect(page).toHaveURL(entry.url)
        await expect(page.getByRole('heading', {level: 1, name: entry.heading, exact: true})).toBeVisible()
      })
    }

    test('a new tip on the home page opens that tip', async ({page}) => {
      await openAs(page, 'user', '/')

      await page.getByRole('region', {name: 'New tips'}).getByRole('link', {name: new RegExp(TIP.wig)}).click()

      await expect(page).toHaveURL('/tips/tip-wig')
      await expect(page.getByRole('heading', {level: 1, name: TIP.wig})).toBeVisible()
    })

    test('a comment on the home page opens the page it is on', async ({page}) => {
      await openAs(page, 'user', '/')

      await page.getByRole('region', {name: 'New comments'}).getByRole('link', {name: /Love the new colours/}).click()

      await expect(page).toHaveURL(/\/news\/news-redesign/)
      await expect(page.getByText('Everything got warmer.')).toBeVisible()
    })

    test('recent news carries a "New" badge until it was opened', async ({page}) => {
      await page.clock.setFixedTime('2026-03-12T10:00:00.000Z')
      await openAs(page, 'user', '/')

      const news = page.getByRole('region', {name: 'Latest news'})
      await expect(news.getByText('New', {exact: true})).toBeVisible()
      await news.getByRole('link', {name: new RegExp(NEWS.redesign)}).click()
      await expect(page.getByText('Everything got warmer.')).toBeVisible()

      await page.goto('/')
      await expect(news.getByRole('link', {name: new RegExp(NEWS.redesign)})).toBeVisible()
      await expect(news.getByText('New', {exact: true})).toHaveCount(0)
    })

    test('the search field opens the actions dialog', async ({page}) => {
      await openAs(page, 'user', '/')

      await page.getByTestId('dashboard-search').click()

      await expect(page.getByRole('combobox', {name: 'Search actions'})).toBeFocused()
      await expect(page).toHaveURL('/')
    })

    test('on a phone the search field goes to the search page', async ({page}) => {
      await page.setViewportSize({width: 390, height: 844})
      await openAs(page, 'user', '/')

      await page.getByTestId('dashboard-search').click()

      await expect(page).toHaveURL('/search')
    })
  })
})

// ─────────────────────────────────────────────────────────────── Tips list

test.describe('tips list', () => {
  test('shows the published tips, newest first, and no drafts @smoke', async ({page}) => {
    await page.goto('/tips')

    await expect(page.getByRole('heading', {level: 1, name: 'Tips & Tricks'})).toBeVisible()
    await expectTipList(page, TIPS_NEWEST_FIRST)
    await expect(page.getByText('Showing 4 tips')).toBeVisible()
    await expect(page.getByText(TIP.draft)).toHaveCount(0)
  })

  test('shows the same tips to a signed-in user', async ({page}) => {
    await openAs(page, 'user2', '/tips')

    await expectTipList(page, TIPS_NEWEST_FIRST)
  })

  test('opening a tip goes to its page', async ({page}) => {
    await page.goto('/tips')

    await page.getByRole('link', {name: TIP.worbla}).click()

    await expect(page).toHaveURL('/tips/tip-worbla')
    await expect(tipResults(page)).toHaveCount(0) // the list is gone, only the article is left
    await expect(page.getByRole('heading', {level: 1, name: TIP.worbla})).toBeVisible()
    await expect(page.getByText('Heat the sheet and press it over a textured mould.')).toBeVisible()
  })

  test.describe('search', () => {
    const searches = [
      {query: 'worbla', why: 'in the title', expected: [TIP.worbla]},
      {query: 'STEAMER', why: 'in the content, ignoring case', expected: [TIP.wig]},
      {query: 'sculpting', why: 'in a tag name', expected: [TIP.worbla]},
      {query: 'wig', why: 'in two tips', expected: [TIP.wigpaint, TIP.wig]},
    ]

    for (const {query, why, expected} of searches) {
      test(`"${query}" narrows the list to the tips that match ${why}`, async ({page}) => {
        await page.goto('/tips')
        await expectTipList(page, TIPS_NEWEST_FIRST)

        await page.getByRole('textbox', {name: 'Search tips'}).fill(query)

        await expectTipList(page, expected)
        await expect(page.getByText(`Showing ${expected.length} tips`)).toBeVisible()
      })
    }

    test('a search without matches shows the empty state, clearing it restores the list', async ({page}) => {
      await page.goto('/tips')
      await expectTipList(page, TIPS_NEWEST_FIRST)

      await page.getByRole('textbox', {name: 'Search tips'}).fill('zzzz nothing like this')

      await expect(page.getByText('No tips match your filters.')).toBeVisible()
      await expectTipList(page, [])

      await page.getByRole('button', {name: 'Clear all filters'}).first().click()

      await expect(page.getByText('No tips match your filters.')).toHaveCount(0)
      await expect(page.getByRole('textbox', {name: 'Search tips'})).toHaveValue('')
      await expectTipList(page, TIPS_NEWEST_FIRST)
    })
  })

  test.describe('filters', () => {
    test('a tag narrows the list to the tips with that tag', async ({page}) => {
      await page.goto('/tips')
      await expectTipList(page, TIPS_NEWEST_FIRST)

      await toggleFilter(page, 'Filter tips', 'Painting')

      await expectTipList(page, [TIP.wigpaint, TIP.prime])
      await expect(page.getByText('Showing 2 tips')).toBeVisible()
    })

    test('two tags show the tips that have either of them', async ({page}) => {
      await page.goto('/tips')
      await expectTipList(page, TIPS_NEWEST_FIRST)

      await toggleFilter(page, 'Filter tips', 'Sculpting')
      await toggleFilter(page, 'Filter tips', 'Wigs')

      await expectTipList(page, [TIP.wigpaint, TIP.wig, TIP.worbla])
    })

    test('a skill level narrows the list to tips up to that level', async ({page}) => {
      await page.goto('/tips')
      await expectTipList(page, TIPS_NEWEST_FIRST)

      await toggleFilter(page, 'Filter tips', 'Easy')

      // Beginner (prime) and Easy (wigpaint); Intermediate (wig) and Advanced (worbla) are above the level.
      await expectTipList(page, [TIP.wigpaint, TIP.prime])
    })

    test('picking a skill level shows it as an active filter that can be removed', async ({page}) => {
      await page.goto('/tips')
      await expectTipList(page, TIPS_NEWEST_FIRST)

      await toggleFilter(page, 'Filter tips', 'Intermediate')

      const active = page.getByRole('group', {name: 'Active filters'})
      await expect(active.getByText('Up to Intermediate')).toBeVisible()

      await page.getByRole('button', {name: 'Clear all filters'}).first().click()

      await expect(page.getByRole('group', {name: 'Active filters'})).toHaveCount(0)
      await expect(page.getByRole('checkbox', {name: 'Intermediate', exact: true})).not.toBeChecked()
    })

    test('a tag that matches nothing in combination with a search shows the empty state, clearing restores everything', async ({page}) => {
      await page.goto('/tips')
      await expectTipList(page, TIPS_NEWEST_FIRST)

      await toggleFilter(page, 'Filter tips', 'Sculpting')
      await page.getByRole('textbox', {name: 'Search tips'}).fill('wig')

      await expect(page.getByText('No tips match your filters.')).toBeVisible()

      await page.getByRole('button', {name: 'Clear all filters'}).first().click()

      await expectTipList(page, TIPS_NEWEST_FIRST)
      await expect(page.getByRole('checkbox', {name: 'Sculpting', exact: true})).not.toBeChecked()
    })

    test('removing the tag chip restores the list', async ({page}) => {
      await page.goto('/tips')
      await toggleFilter(page, 'Filter tips', 'Painting')
      await expectTipList(page, [TIP.wigpaint, TIP.prime])

      const active = page.getByRole('group', {name: 'Active filters'})
      await expect(active.getByText('Painting')).toBeVisible()
      await active.getByRole('button', {name: 'Close'}).click()

      await expect(page.getByRole('checkbox', {name: 'Painting', exact: true})).not.toBeChecked()
      await expectTipList(page, TIPS_NEWEST_FIRST)
    })
  })

  test.describe('view and sort', () => {
    test('list view shows the same tips as grid view', async ({page}) => {
      await page.goto('/tips')
      await expectTipList(page, TIPS_NEWEST_FIRST)
      // Only the list layout has a "Read More" button per tip.
      await expect(page.getByRole('button', {name: 'Read More'})).toHaveCount(0)

      await page.getByRole('button', {name: 'List view'}).click()

      await expect(page.getByRole('button', {name: 'List view'})).toHaveAttribute('aria-pressed', 'true')
      await expect(page.getByRole('button', {name: 'Read More'})).toHaveCount(4)
      await expectTipList(page, TIPS_NEWEST_FIRST)

      await page.getByRole('button', {name: 'Grid view'}).click()

      await expect(page.getByRole('button', {name: 'Read More'})).toHaveCount(0)
      await expectTipList(page, TIPS_NEWEST_FIRST)
    })

    const sorts = [
      {option: 'Title A–Z', expected: [TIP.prime, TIP.worbla, TIP.wig, TIP.wigpaint]},
      {option: 'Title Z–A', expected: [TIP.wigpaint, TIP.wig, TIP.worbla, TIP.prime]},
    ]
    for (const {option, expected} of sorts) {
      test(`sort "${option}" orders the same tips`, async ({page}) => {
        await page.goto('/tips')
        await expectTipList(page, TIPS_NEWEST_FIRST)

        await chooseSort(page, option)

        await expectTipList(page, expected)
      })
    }

    test('sort "Most Votes" puts the best voted tips first', async ({page}) => {
      await page.goto('/tips')
      await expectTipList(page, TIPS_NEWEST_FIRST)

      await chooseSort(page, 'Most Votes')

      // wig has +3, prime +1, the rest 0
      await expect.poll(async () => (await listedTitles(tipResults(page), Object.values(TIP))).slice(0, 2)).toEqual([TIP.wig, TIP.prime])
      await expect(tipResults(page).getByRole('link')).toHaveCount(4)
    })

    test('sort "Newest" returns after another sort', async ({page}) => {
      await page.goto('/tips')
      await chooseSort(page, 'Title A–Z')
      await expectTipList(page, [TIP.prime, TIP.worbla, TIP.wig, TIP.wigpaint])

      await chooseSort(page, 'Newest')

      await expectTipList(page, TIPS_NEWEST_FIRST)
    })
  })

  test('empty list shows the empty state', async ({page}) => {
    await seedBrowseData(page, {Tip: []})
    await page.goto('/tips')

    await expect(page.getByText('No tips shared yet. Have some advice to share?')).toBeVisible()
    await expect(tipResults(page).getByRole('link')).toHaveCount(0)
  })

  test('the owner finds their draft under "My Tips", everybody else never sees it in the list', async ({page}) => {
    await openAs(page, 'user', '/tips')
    await expectTipList(page, TIPS_NEWEST_FIRST)

    await toggleFilter(page, 'Filter tips', 'My Tips')

    // `user` owns prime and the draft.
    await expectTipList(page, [TIP.draft, TIP.prime])
  })

  test('the quick filters ("My Favourites", "My Tips") are only offered to signed-in users', async ({page}) => {
    await page.goto('/tips')
    await expectTipList(page, TIPS_NEWEST_FIRST)
    await expect(page.getByRole('checkbox', {name: 'My Tips'})).toHaveCount(0)
    await expect(page.getByRole('checkbox', {name: 'My Favourites'})).toHaveCount(0)

    await openAs(page, 'user', '/tips')

    await expect(page.getByRole('checkbox', {name: 'My Tips'})).toBeVisible()
    await expect(page.getByRole('checkbox', {name: 'My Favourites'})).toBeVisible()
  })

  test('"Add Tip" is offered to a signed-in user, not to a guest', async ({page}) => {
    await page.goto('/tips')
    await expectTipList(page, TIPS_NEWEST_FIRST)
    await expect(page.getByRole('link', {name: 'Add Tip'})).toHaveCount(0)

    await openAs(page, 'user', '/tips')

    await expect(page.getByRole('link', {name: 'Add Tip'})).toBeVisible()
  })
})

// ─────────────────────────────────────────────────────────────── Tip detail

test.describe('tip detail', () => {
  test('shows title, rendered content, tags, skill level and required materials @smoke', async ({page}) => {
    await page.goto('/tips/tip-prime')

    await expect(page.getByRole('heading', {level: 1, name: TIP.prime})).toBeVisible()
    // Markdown is rendered, not shown raw.
    await expect(page.locator('strong', {hasText: 'flexible primer'})).toBeVisible()
    await expect(page.getByRole('heading', {name: 'Why it matters'})).toBeVisible()
    await expect(page.getByText('**flexible primer**')).toHaveCount(0)
    await expect(page.getByText('## Why it matters')).toHaveCount(0)

    await expect(page.getByRole('list', {name: 'Tags'}).getByText('Painting')).toBeVisible()
    await expect(page.getByRole('list', {name: 'Required Materials'}).getByText('EVA foam')).toBeVisible()
    await expect(page.getByRole('list', {name: 'Required Materials'}).getByText('Flexible primer')).toBeVisible()
  })

  test('the sidebar lists skill level, time and budget of the tip', async ({page}) => {
    await page.goto('/tips/tip-prime')

    const details = page.getByRole('complementary', {name: 'More about this tip'})
    await expect(details.getByRole('term')).toHaveText(['Skill Level', 'Time Required', 'Budget Impact'])
    await expect(details.getByRole('definition')).toHaveText(['Skill Level: Beginner', 'Under 1 hour', 'Cheap'])
  })

  test('another tip shows its own level, so the sidebar is not a constant', async ({page}) => {
    await page.goto('/tips/tip-worbla')

    const details = page.getByRole('complementary', {name: 'More about this tip'})
    await expect(details.getByRole('definition')).toHaveText(['Skill Level: Advanced', 'Requires a weekend or longer', 'Investment'])
  })

  test('shows the vote counts of the tip', async ({page}) => {
    await page.goto('/tips/tip-prime')

    await expect(page.getByRole('button', {name: 'Worked for me! (2)'})).toBeVisible()
    await expect(page.getByRole('button', {name: "Didn't work (1)"})).toBeVisible()
  })

  test('links the author to their profile', async ({page}) => {
    await page.goto('/tips/tip-prime')

    await expect(page.getByText('Contributed by Cosplayer')).toBeVisible()
    const profileLink = page.getByRole('link', {name: /See all tips & stores by Cosplayer/})
    await expect(profileLink).toHaveAttribute('href', '/profile/@cosplayer')

    await profileLink.click()

    await expect(page).toHaveURL('/profile/@cosplayer')
  })

  test('suggests the stores for its materials and related tips with a shared tag', async ({page}) => {
    await page.goto('/tips/tip-prime')

    const stores = page.getByRole('heading', {name: 'Where to find materials'})
    await expect(stores).toBeVisible()
    await expect(page.getByRole('link', {name: STORE.foam})).toBeVisible()
    await expect(page.getByRole('link', {name: STORE.planet})).toBeVisible()
    await expect(page.getByRole('link', {name: STORE.wigs})).toHaveCount(0)

    // Shares the tag "Painting"; the draft shares it too but is not public.
    await expect(page.getByRole('link', {name: /Weather a wig with acrylic paint/})).toBeVisible()
    await expect(page.getByRole('link', {name: new RegExp(TIP.draft)})).toHaveCount(0)
  })

  test('a related store leads to that store', async ({page}) => {
    await page.goto('/tips/tip-prime')

    await page.getByRole('link', {name: STORE.foam}).click()

    await expect(page).toHaveURL('/stores/store-foam')
    await expect(page.getByRole('heading', {level: 1, name: STORE.foam})).toBeVisible()
  })

  test('a related tip leads to that tip', async ({page}) => {
    await page.goto('/tips/tip-prime')

    await page.getByRole('link', {name: /Weather a wig with acrylic paint/}).click()

    await expect(page).toHaveURL('/tips/tip-wigpaint')
    await expect(page.getByRole('heading', {level: 1, name: TIP.wigpaint})).toBeVisible()
  })

  test('"Back to Tips" returns to the list', async ({page}) => {
    await page.goto('/tips')
    await page.getByRole('link', {name: TIP.wig}).click()
    await expect(page).toHaveURL('/tips/tip-wig')

    await page.getByRole('button', {name: 'Back to Tips'}).click()

    await expect(page).toHaveURL(/\/tips$/)
    await expect(page.getByRole('heading', {level: 1, name: 'Tips & Tricks'})).toBeVisible()
  })

  test('an unknown tip shows "not found"', async ({page}) => {
    await page.goto('/tips/does-not-exist')

    await expect(page.getByRole('heading', {level: 1, name: 'Page not found'})).toBeVisible()
  })

  test.describe('comments', () => {
    test('a guest reads the comments and replies', async ({page}) => {
      await page.goto('/tips/tip-prime')

      await expect(page.getByRole('heading', {name: 'Comments (2)'})).toBeVisible()
      await expect(page.getByText('Thanks, this saved my armour')).toBeVisible()
      await expect(page.getByText('Glad it helped you')).toBeVisible()
      await expect(page.getByRole('link', {name: 'Maker Two'})).toHaveAttribute('href', '/profile/@maker2')
    })

    test('a guest is asked to sign in instead of getting a comment box', async ({page}) => {
      await page.goto('/tips/tip-prime')
      await expect(page.getByText('Thanks, this saved my armour')).toBeVisible()

      await expect(page.getByRole('textbox', {name: 'Add your thoughts...'})).toHaveCount(0)
      await expect(page.getByRole('button', {name: 'Post Comment'})).toBeDisabled()
      const signIn = page.getByRole('link', {name: 'Sign in to join the conversation'})
      await expect(signIn).toHaveAttribute('href', '/login?redirect=/tips/tip-prime')

      await signIn.click()

      await expect(page).toHaveURL('/login?redirect=/tips/tip-prime')
    })

    test('a signed-in user gets the comment box and no sign-in prompt', async ({page}) => {
      await openAs(page, 'user2', '/tips/tip-prime')
      await expect(page.getByText('Thanks, this saved my armour')).toBeVisible()

      await expect(page.getByRole('textbox', {name: 'Add your thoughts...'})).toBeVisible()
      await expect(page.getByRole('link', {name: 'Sign in to join the conversation'})).toHaveCount(0)
    })

    test('a tip without comments says so', async ({page}) => {
      await page.goto('/tips/tip-worbla')

      await expect(page.getByText('No comments yet. Be the first!')).toBeVisible()
    })
  })

  test.describe('vote and favourite controls', () => {
    test('for a guest the vote buttons are disabled and point to sign-in; there is no favourite button', async ({page}) => {
      await page.goto('/tips/tip-prime')

      await expect(page.getByRole('button', {name: /Worked for me!/})).toBeDisabled()
      await expect(page.getByRole('button', {name: /Didn't work/})).toBeDisabled()
      await expect(page.getByRole('link', {name: 'Sign in to vote'})).toHaveAttribute('href', '/login?redirect=/tips/tip-prime')
      await expect(page.getByRole('button', {name: 'Add to Favourites'})).toHaveCount(0)
    })

    test('a guest cannot change the vote count', async ({page}) => {
      await page.goto('/tips/tip-prime')

      await page.getByRole('button', {name: /Worked for me!/}).click({force: true})

      await expect(page.getByRole('button', {name: 'Worked for me! (2)'})).toBeVisible()
    })

    test('for a signed-in user the vote buttons work and there is a favourite button', async ({page}) => {
      await openAs(page, 'user', '/tips/tip-prime')

      await expect(page.getByRole('button', {name: 'Worked for me! (2)'})).toBeEnabled()
      await expect(page.getByRole('button', {name: "Didn't work (1)"})).toBeEnabled()
      await expect(page.getByRole('link', {name: 'Sign in to vote'})).toHaveCount(0)
      await expect(page.getByRole('button', {name: 'Add to Favourites'})).toBeEnabled()

      await page.getByRole('button', {name: 'Worked for me! (2)'}).click()

      await expect(page.getByRole('button', {name: 'Worked for me! (3)'})).toBeVisible()
    })
  })

  test.describe('drafts', () => {
    test('the owner can open their own draft', async ({page}) => {
      await openAs(page, 'user', '/tips/tip-draft')

      await expect(page.getByRole('heading', {level: 1, name: TIP.draft})).toBeVisible()
      await expect(page.getByText('Draft text nobody should read yet.')).toBeVisible()
    })

    test('a moderator can open any draft', async ({page}) => {
      await openAs(page, 'moderator', '/tips/tip-draft')

      await expect(page.getByRole('heading', {level: 1, name: TIP.draft})).toBeVisible()
    })

    // What the visitor is shown INSTEAD of the draft is a policy decision (a 404): see policy-decisions.spec.ts.
    for (const persona of ['guest', 'user2'] as const) {
      test(`${persona} never sees the draft`, async ({page}) => {
        await openAs(page, persona, '/tips/tip-draft')

        await expect(page.getByText('Draft text nobody should read yet.')).toHaveCount(0)
        await expect(page.getByText(TIP.draft)).toHaveCount(0)
      })
    }
  })
})

// ─────────────────────────────────────────────────────────────── Stores list

test.describe('stores list', () => {
  test('shows all stores, newest first', async ({page}) => {
    await page.goto('/stores')

    await expect(page.getByRole('heading', {level: 1, name: 'Stores'})).toBeVisible()
    await expectStoreList(page, STORES_NEWEST_FIRST)
    await expect(page.getByText('Showing 4 stores')).toBeVisible()
  })

  test('a signed-in user sees the same stores', async ({page}) => {
    await openAs(page, 'user2', '/stores')

    await expectStoreList(page, STORES_NEWEST_FIRST)
  })

  test('opening a store goes to its page', async ({page}) => {
    await page.goto('/stores')

    await page.getByRole('link', {name: new RegExp(STORE.wigs)}).first().click()

    await expect(page).toHaveURL('/stores/store-wigs')
    await expect(page.getByRole('heading', {level: 1, name: STORE.wigs})).toBeVisible()
  })

  test.describe('search', () => {
    const searches = [
      {query: 'wonders', why: 'in the name', expected: [STORE.wigs]},
      {query: 'thermoplastics', why: 'in the description', expected: [STORE.foam]},
      {query: 'fabricfiesta', why: 'in the website address', expected: [STORE.fabric]},
      {query: 'FOAM', why: 'in names and tags, ignoring case', expected: [STORE.planet, STORE.foam]},
    ]
    for (const {query, why, expected} of searches) {
      test(`"${query}" narrows the list to the stores that match ${why}`, async ({page}) => {
        await page.goto('/stores')
        await expectStoreList(page, STORES_NEWEST_FIRST)

        await page.getByRole('textbox', {name: 'Search stores'}).fill(query)

        await expectStoreList(page, expected)
        await expect(page.getByText(`Showing ${expected.length} store`)).toBeVisible()
      })
    }

    test('a search without matches shows the empty state, clearing restores the list', async ({page}) => {
      await page.goto('/stores')
      await expectStoreList(page, STORES_NEWEST_FIRST)

      await page.getByRole('textbox', {name: 'Search stores'}).fill('zzzz nothing')

      await expect(page.getByText('No stores match your filters.')).toBeVisible()
      await expectStoreList(page, [])

      await page.getByRole('button', {name: 'Clear all filters'}).first().click()

      await expect(page.getByText('No stores match your filters.')).toHaveCount(0)
      await expectStoreList(page, STORES_NEWEST_FIRST)
    })
  })

  test.describe('filters', () => {
    const filters = [
      {facet: 'tag "Wigs"', pick: 'Wigs', expected: [STORE.wigs]},
      {facet: 'tag "Foam"', pick: 'Foam', expected: [STORE.planet, STORE.foam]},
      {facet: 'price range "Premium"', pick: 'Premium', expected: [STORE.wigs]},
      {facet: 'price range "Budget"', pick: 'Budget', expected: [STORE.planet, STORE.foam]},
      {facet: 'shipping time "Same day"', pick: 'Same day', expected: [STORE.planet]},
      {facet: 'ships from "China"', pick: 'China', expected: [STORE.wigs]},
      {facet: 'ships from "US"', pick: 'US', expected: [STORE.planet, STORE.fabric]},
      {facet: 'payment method "Credit card"', pick: 'Credit card', expected: [STORE.fabric]},
    ]
    for (const {facet, pick, expected} of filters) {
      test(`${facet} narrows the list`, async ({page}) => {
        await page.goto('/stores')
        await expectStoreList(page, STORES_NEWEST_FIRST)

        await toggleFilter(page, 'Filter stores', pick)

        await expectStoreList(page, expected)
        await expect(page.getByText(`Showing ${expected.length} store`)).toBeVisible()
      })
    }

    test('filters from different groups combine, and "Clear all filters" restores the list', async ({page}) => {
      await page.goto('/stores')
      await expectStoreList(page, STORES_NEWEST_FIRST)

      await toggleFilter(page, 'Filter stores', 'Foam')
      await toggleFilter(page, 'Filter stores', 'US')
      await expectStoreList(page, [STORE.planet])

      await toggleFilter(page, 'Filter stores', 'Premium')
      await expect(page.getByText('No stores match your filters.')).toBeVisible()

      await page.getByRole('button', {name: 'Clear all filters'}).first().click()

      await expectStoreList(page, STORES_NEWEST_FIRST)
      await expect(page.getByRole('checkbox', {name: 'Foam', exact: true})).not.toBeChecked()
    })
  })

  test.describe('view and sort', () => {
    test('list view shows the same stores as grid view', async ({page}) => {
      await page.goto('/stores')
      await expectStoreList(page, STORES_NEWEST_FIRST)

      await page.getByRole('button', {name: 'List view'}).click()

      await expect(page.getByRole('button', {name: 'List view'})).toHaveAttribute('aria-pressed', 'true')
      await expectStoreList(page, STORES_NEWEST_FIRST)

      await page.getByRole('button', {name: 'Grid view'}).click()

      await expect(page.getByRole('button', {name: 'Grid view'})).toHaveAttribute('aria-pressed', 'true')
      await expectStoreList(page, STORES_NEWEST_FIRST)
    })

    const sorts = [
      {option: 'Name A–Z', expected: [STORE.planet, STORE.fabric, STORE.foam, STORE.wigs]},
      {option: 'Name Z–A', expected: [STORE.wigs, STORE.foam, STORE.fabric, STORE.planet]},
    ]
    for (const {option, expected} of sorts) {
      test(`sort "${option}" orders the same stores`, async ({page}) => {
        await page.goto('/stores')
        await expectStoreList(page, STORES_NEWEST_FIRST)

        await chooseSort(page, option)

        await expectStoreList(page, expected)
      })
    }

    test('sort "Most Votes" puts the best voted store first', async ({page}) => {
      await page.goto('/stores')
      await expectStoreList(page, STORES_NEWEST_FIRST)

      await chooseSort(page, 'Most Votes')

      await expect.poll(async () => (await listedTitles(storeResults(page), Object.values(STORE)))[0]).toBe(STORE.foam)
    })
  })

  test('empty list shows the empty state', async ({page}) => {
    await seedBrowseData(page, {Store: []})
    await page.goto('/stores')

    await expect(page.getByText('No stores found.')).toBeVisible()
    await expect(storeResults(page).getByRole('link')).toHaveCount(0)
  })

  test('"My Stores" and "My Favourites" quick filters are only offered to signed-in users', async ({page}) => {
    await page.goto('/stores')
    await expectStoreList(page, STORES_NEWEST_FIRST)
    await expect(page.getByRole('checkbox', {name: 'My Stores'})).toHaveCount(0)
    await expect(page.getByRole('checkbox', {name: 'My Favourites'})).toHaveCount(0)

    await openAs(page, 'user', '/stores')
    await toggleFilter(page, 'Filter stores', 'My Stores')

    // `user` owns only Fabric Fiesta.
    await expectStoreList(page, [STORE.fabric])
  })
})

// ─────────────────────────────────────────────────────────────── Store detail

test.describe('store detail', () => {
  test('shows name, rendered description, website link and materials', async ({page}) => {
    await page.goto('/stores/store-foam')

    await expect(page.getByRole('heading', {level: 1, name: STORE.foam})).toBeVisible()
    await expect(page.locator('strong', {hasText: 'thermoplastics'})).toBeVisible()
    await expect(page.getByText('**thermoplastics**')).toHaveCount(0)
    await expect(page.getByText('Materials sold')).toBeVisible()
    await expect(page.getByRole('listitem').filter({hasText: /^Foam$/})).toBeVisible()
  })

  test('the website links go to the store address in a new tab', async ({page}) => {
    await page.goto('/stores/store-foam')

    const visit = page.getByRole('link', {name: 'Visit foamdepot.example'})
    await expect(visit).toHaveAttribute('href', 'https://www.foamdepot.example/shop')
    await expect(visit).toHaveAttribute('target', '_blank')
    await expect(visit).toHaveAttribute('rel', /noopener/)
    const domain = page.getByRole('link', {name: 'foamdepot.example', exact: true})
    await expect(domain).toHaveAttribute('href', 'https://www.foamdepot.example/shop')
  })

  test('another store links to its own website', async ({page}) => {
    await page.goto('/stores/store-wigs')

    await expect(page.getByRole('link', {name: 'Visit wigwonders.example'})).toHaveAttribute('href', 'https://wigwonders.example')
  })

  test('lists the facts: ships from, payment, languages, shipping time and price range', async ({page}) => {
    await page.goto('/stores/store-foam')

    await expect(page.getByRole('term')).toHaveText([
      'Ships From',
      'Payment methods',
      'Customer service language',
      'Shipping Time',
      'Price Range',
    ])
    await expect(page.getByRole('definition')).toHaveText(['EU', 'iDEAL, PayPal', 'English, Dutch', 'Several days', 'Budget'])
  })

  test('another store lists its own facts, and leaves out what it does not have', async ({page}) => {
    await page.goto('/stores/store-wigs')

    await expect(page.getByRole('term')).toHaveText(['Ships From', 'Payment methods', 'Shipping Time', 'Price Range'])
    await expect(page.getByRole('definition')).toHaveText(['China', 'PayPal', 'Several weeks', 'Premium'])
  })

  test('shows the vote counts', async ({page}) => {
    await page.goto('/stores/store-foam')

    await expect(page.getByRole('button', {name: 'Recommended (2)', exact: true})).toBeVisible()
    await expect(page.getByRole('button', {name: 'Not recommended (1)'})).toBeVisible()
  })

  test('links the contributor to their profile', async ({page}) => {
    await page.goto('/stores/store-foam')

    await expect(page.getByText('Contributed by Admin')).toBeVisible()
    await expect(page.getByRole('link', {name: /See all tips & stores by Admin/})).toHaveAttribute('href', '/profile/@admin')
  })

  test('suggests alternative stores and tips that use its materials', async ({page}) => {
    await page.goto('/stores/store-foam')

    await expect(page.getByRole('heading', {name: 'Alternative stores'})).toBeVisible()
    await expect(page.getByRole('link', {name: new RegExp(STORE.planet)})).toBeVisible()
    await expect(page.getByRole('link', {name: new RegExp(STORE.wigs)})).toHaveCount(0)
    await expect(page.getByRole('link', {name: new RegExp(TIP.prime)})).toBeVisible()
  })

  test('a store without related tips or alternatives says so', async ({page}) => {
    await page.goto('/stores/store-wigs')

    await expect(page.getByText('No other stores sell these materials yet.')).toBeVisible()
    await expect(page.getByText('No tips use these materials yet.')).toBeVisible()
  })

  test('an alternative store leads to that store', async ({page}) => {
    await page.goto('/stores/store-foam')

    await page.getByRole('link', {name: new RegExp(STORE.planet)}).click()

    await expect(page).toHaveURL('/stores/store-planet')
    await expect(page.getByRole('heading', {level: 1, name: STORE.planet})).toBeVisible()
  })

  test('"Back to Stores" returns to the list', async ({page}) => {
    await page.goto('/stores')
    await page.getByRole('link', {name: new RegExp(STORE.fabric)}).first().click()
    await expect(page).toHaveURL('/stores/store-fabric')

    await page.getByRole('button', {name: 'Back to Stores'}).click()

    await expect(page).toHaveURL(/\/stores$/)
    await expect(page.getByRole('heading', {level: 1, name: 'Stores'})).toBeVisible()
  })

  test('an unknown store shows "not found"', async ({page}) => {
    await page.goto('/stores/does-not-exist')

    await expect(page.getByRole('heading', {level: 1, name: 'Page not found'})).toBeVisible()
  })

  test.describe('comments', () => {
    test('a guest reads the reviews and is asked to sign in instead of getting a comment box', async ({page}) => {
      await page.goto('/stores/store-foam')

      await expect(page.getByText('Fast delivery to Belgium')).toBeVisible()
      await expect(page.getByRole('textbox', {name: 'Add your thoughts...'})).toHaveCount(0)
      await expect(page.getByRole('link', {name: 'Sign in to join the conversation'})).toHaveAttribute('href', '/login?redirect=/stores/store-foam')
    })

    test('a signed-in user gets the comment box', async ({page}) => {
      await openAs(page, 'user', '/stores/store-foam')
      await expect(page.getByText('Fast delivery to Belgium')).toBeVisible()

      await expect(page.getByRole('textbox', {name: 'Add your thoughts...'})).toBeVisible()
      await expect(page.getByRole('link', {name: 'Sign in to join the conversation'})).toHaveCount(0)
    })
  })

  test.describe('recommend and favourite controls', () => {
    test('a guest is told to sign in when recommending, and the count does not change', async ({page}) => {
      await page.goto('/stores/store-foam')
      await expect(page.getByRole('button', {name: 'Recommended (2)', exact: true})).toBeVisible()

      await page.getByRole('button', {name: 'Recommended (2)', exact: true}).click()

      await expect(page.getByText('You must be signed in to do that.')).toBeVisible()
      await expect(page.getByRole('button', {name: 'Recommended (2)', exact: true})).toBeVisible()
    })

    test('a signed-in user can favourite the store', async ({page}) => {
      // Intended: like on a tip, a signed-in user has an enabled "Add to Favourites" button, a guest has none.
      await page.goto('/stores/store-foam')
      await expect(page.getByRole('button', {name: 'Recommended (2)', exact: true})).toBeVisible()
      await expect(page.getByRole('button', {name: 'Add to Favourites'})).toHaveCount(0)

      await openAs(page, 'user', '/stores/store-foam')

      await expect(page.getByRole('button', {name: 'Add to Favourites'})).toBeEnabled()
    })

    test('a signed-in user can recommend a store and the count goes up', async ({page}) => {
      // A store nobody voted on yet: the mock does not scope `list({authMode: 'userPool'})` to the owner, so on a store
      // with votes of others the page would think they are the visitor's own.
      await openAs(page, 'user', '/stores/store-fabric')
      await expect(page.getByRole('button', {name: 'Recommended (0)', exact: true})).toBeVisible()

      await page.getByRole('button', {name: 'Recommended (0)', exact: true}).click()

      await expect(page.getByRole('button', {name: 'Recommended (1)', exact: true})).toBeVisible()
      await expect(page.getByText('You must be signed in to do that.')).toHaveCount(0)
    })
  })
})

// ─────────────────────────────────────────────────────────────── News

test.describe('news list', () => {
  const newsOrder = async (page: Page) =>
    (await page.getByRole('heading').allInnerTexts()).filter((text) => Object.values(NEWS).includes(text))

  test('shows published news, newest first, without unpublished items', async ({page}) => {
    await page.goto('/news')

    await expect(page.getByRole('heading', {level: 1, name: 'News'})).toBeVisible()
    await expect.poll(() => newsOrder(page)).toEqual([NEWS.redesign, NEWS.community, NEWS.convention])
    await expect(page.getByText(NEWS.unpublished)).toHaveCount(0)
  })

  test('shows the summary and the comment count of each item', async ({page}) => {
    await page.goto('/news')

    await expect(page.getByText('The new look is live.')).toBeVisible()
    await expect(page.getByText('Which events are worth a trip this year.')).toBeVisible()
    await expect(page.getByRole('link', {name: `1 comment: ${NEWS.redesign}`})).toBeVisible()
  })

  test('the newest item can be read in full without opening it; older ones are closed rows under their month', async ({page}) => {
    await page.goto('/news')

    await expect(page.getByText('Everything got warmer.')).toBeVisible()
    await expect(page.getByRole('button', {name: NEWS.redesign, exact: true})).toHaveCount(0)
    await expect(page.getByRole('region', {name: /^[A-Z][a-z]+ \d{4}$/}).getByRole('button', {name: NEWS.community, exact: true})).toHaveAttribute('aria-expanded', 'false')
    await expect(page.getByText('We met, we sewed, we laughed.')).toHaveCount(0)
  })

  test('an older item opens and closes in place, with the keyboard too', async ({page}) => {
    await page.goto('/news')
    const row = page.getByRole('button', {name: NEWS.community, exact: true})
    const article = page.getByText('We met, we sewed, we laughed.')

    await expect(page.getByText('Contributed by Admin')).toBeVisible()
    await row.click()
    await expect(row).toHaveAttribute('aria-expanded', 'true')
    await expect(article).toBeVisible()
    await expect(page.getByText('Contributed by Moderator')).toBeVisible()
    await expect(page).toHaveURL('/news')

    await row.press('Enter')
    await expect(row).toHaveAttribute('aria-expanded', 'false')
    await expect(article).toBeHidden()
  })

  test('a signed-in user sees the same news', async ({page}) => {
    await openAs(page, 'user2', '/news')

    await expect.poll(() => newsOrder(page)).toEqual([NEWS.redesign, NEWS.community, NEWS.convention])
  })

  test('the title of the newest item goes to its article', async ({page}) => {
    await page.goto('/news')

    await page.getByRole('link', {name: NEWS.redesign, exact: true}).click()

    await expect(page).toHaveURL('/news/news-redesign')
    await expect(page.getByRole('heading', {level: 1, name: NEWS.redesign})).toBeVisible()
  })

  test('the comments button of an opened item goes to its article', async ({page}) => {
    await page.goto('/news')
    await page.getByRole('button', {name: NEWS.community, exact: true}).click()

    await page.getByRole('link', {name: `Write a comment: ${NEWS.community}`}).click()

    await expect(page).toHaveURL('/news/news-community')
    await expect(page.getByText('We met, we sewed, we laughed.')).toHaveCount(1)
    await expect(page.getByText('We met, we sewed, we laughed.')).toBeVisible()
  })

  test('without news the empty state shows', async ({page}) => {
    await seedBrowseData(page, {NewsItem: []})
    await page.goto('/news')

    await expect(page.getByText('No news posted yet.')).toBeVisible()
  })
})

test.describe('news detail', () => {
  test('shows title, summary, rendered content and the author', async ({page}) => {
    await page.goto('/news/news-redesign')

    await expect(page.getByText(NEWS.redesign, {exact: true}).last()).toBeVisible()
    await expect(page.getByText('The new look is live.')).toBeVisible()
    await expect(page.locator('strong', {hasText: 'redesign'})).toBeVisible()
    await expect(page.getByRole('heading', {name: 'What changed'})).toBeVisible()
    await expect(page.getByText('Everything got warmer.')).toBeVisible()
    await expect(page.getByText('**redesign**')).toHaveCount(0)
    await expect(page.getByText('Contributed by Admin')).toBeVisible()
  })

  test('"Back to News" leads back to the list', async ({page}) => {
    await page.goto('/news/news-redesign')

    await page.getByRole('link', {name: 'Back to News'}).click()

    await expect(page).toHaveURL('/news')
    await expect(page.getByRole('heading', {level: 1, name: 'News'})).toBeVisible()
  })

  test('a guest reads the comments and is asked to sign in to write one', async ({page}) => {
    await page.goto('/news/news-redesign')

    await expect(page.getByText('Love the new colours')).toBeVisible()
    await expect(page.getByRole('textbox', {name: 'Add your thoughts...'})).toHaveCount(0)
    await expect(page.getByRole('link', {name: 'Sign in to join the conversation'})).toHaveAttribute('href', '/login?redirect=/news/news-redesign')
  })

  test('a signed-in user gets the comment box', async ({page}) => {
    await openAs(page, 'user', '/news/news-redesign')
    await expect(page.getByText('Love the new colours')).toBeVisible()

    await expect(page.getByRole('textbox', {name: 'Add your thoughts...'})).toBeVisible()
  })

  test('readers cannot delete news: no delete control for guests and regular users', async ({page}) => {
    await page.goto('/news/news-redesign')
    await expect(page.getByText('The new look is live.')).toBeVisible()
    await expect(page.getByRole('button', {name: /delete/i})).toHaveCount(0)

    await openAs(page, 'user', '/news/news-redesign')
    await expect(page.getByText('The new look is live.')).toBeVisible()
    await expect(page.getByRole('button', {name: /delete/i})).toHaveCount(0)
  })

  test('an unknown news item shows "not found"', async ({page}) => {
    await page.goto('/news/does-not-exist')

    await expect(page.getByRole('heading', {level: 1, name: 'Page not found'})).toBeVisible()
  })
})

// ─────────────────────────────────────────────────────────────── Navigation

const NAV_PERSONAS = ['guest', 'user'] as const

const NAV_ITEMS = [
  {name: 'Stores', url: '/stores', heading: 'Stores'},
  {name: 'Tips & Tricks', url: '/tips', heading: 'Tips & Tricks'},
  {name: 'News', url: '/news', heading: 'News'},
]

test.describe('main navigation', () => {
  for (const persona of NAV_PERSONAS) {
    const nav = (page: Page) => page.getByRole('navigation', {name: 'Navigation'})

    test(`${persona}: Home, Stores, Tips and News are all in the navigation`, async ({page}) => {
      await openAs(page, persona, '/')

      await expect(nav(page)).toBeVisible()
      for (const name of ['Home', 'Stores', 'Tips & Tricks', 'News']) {
        await expect(nav(page).getByRole('link', {name, exact: true})).toBeVisible()
      }
      await expect(page.locator('.kraft-topnav')).toBeVisible()
    })

    for (const item of NAV_ITEMS) {
      test(`${persona}: "${item.name}" leads to ${item.url}`, async ({page}) => {
        await openAs(page, persona, '/')

        await nav(page).getByRole('link', {name: item.name, exact: true}).click()

        await expect(page).toHaveURL(item.url)
        await expect(page.getByRole('heading', {level: 1, name: item.heading})).toBeVisible()
        await expect(nav(page).getByRole('link', {name: item.name, exact: true})).toHaveAttribute('aria-current', 'page')
      })
    }

    test(`${persona}: "Home" leads back to the home page`, async ({page}) => {
      await openAs(page, persona, '/tips')
      await expect(page.getByRole('heading', {level: 1, name: 'Tips & Tricks'})).toBeVisible()

      await nav(page).getByRole('link', {name: 'Home', exact: true}).click()

      await expect(page).toHaveURL('/')
      await expect(page.getByRole('heading', {level: 1, name: persona === 'guest' ? /cosplay$/ : 'Welcome back!'})).toBeVisible()
    })
  }
})
