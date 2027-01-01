import {expect, test} from './fixtures/mock-mode'
import {signInAsPersona, type Persona} from './helpers/personas'
import {
  OTHER_TIP,
  OWN_TIP,
  OWNER,
  commentBody,
  clickCommentAction,
  hasCommentAction,
  gotoInApp,
  mockRecords,
  openTipMenu,
  tipMenuDelete,
  tipMenuEdit,
  postComment,
  seedTips,
  signInRequiringMember,
  switchPersonaInApp,
  tipCard,
  tipHeading,
  tipRecord,
  commentRecord,
} from './helpers/contributeTips'
import type {Page} from '@playwright/test'

// Who may add a tip: every member and moderators (Tip: create). Admin may too, but is covered by mock-crud-ownership.
const TIP_CREATORS = ['user', 'moderator'] as const satisfies readonly Persona[]

const NEW_TIP = {
  title: 'Weather armour with sponge dabbing',
  content: 'Dab dark paint on edges, then wipe it back with a dry sponge.',
  tag: 'Painting',
  skill: 'Intermediate',
  time: 'Under 1 hour',
  budget: 'Cheap',
  safety: 'Fire hazard',
  material: 'Sponge brushes',
}

const publishedTips = async (page: Page) => (await mockRecords(page, 'Tip')).filter((tip) => tip.published === true)

/** The detail page of a tip: its heading is there and the editor/previous page has left the DOM. */
async function expectTipDetail(page: Page, title: string) {
  await expect(page).toHaveURL(/\/tips\/[\w-]+$/)
  await expect(tipHeading(page, title)).toBeVisible()
  await expect(page.getByRole('button', {name: /^Publish/})).toHaveCount(0)
}

// --- add: wizard ----------------------------------------------------------------------------------------------------

/** Answers wizard steps 1..upTo-1 correctly (so step `upTo` can be tested), with NEW_TIP's answers. */
async function answerWizardSteps(page: Page, upTo: number) {
  const next = () => page.getByRole('button', {name: 'Next'}).click()
  if (upTo > 1) { await page.getByRole('textbox', {name: 'Title'}).fill(NEW_TIP.title); await next() }
  if (upTo > 2) { await page.getByRole('button', {name: NEW_TIP.tag, exact: true}).click(); await next() }
  if (upTo > 3) { await page.getByRole('radio', {name: new RegExp(NEW_TIP.skill)}).click(); await next() }
  if (upTo > 4) { await page.getByRole('radio', {name: new RegExp(NEW_TIP.time)}).click(); await next() }
  if (upTo > 5) { await page.getByRole('radio', {name: new RegExp(NEW_TIP.budget)}).click(); await next() }
  if (upTo > 6) { await page.getByRole('switch', {name: NEW_TIP.safety}).click(); await next() }
  if (upTo > 7) {
    await page.getByRole('textbox', {name: 'Search or add'}).fill(NEW_TIP.material)
    await page.getByText(`Add “${NEW_TIP.material}”`).click()
    await next()
  }
}

async function completeWizard(page: Page) {
  await answerWizardSteps(page, 8)
  await expect(page.getByRole('heading', {name: 'Check your tip'})).toBeVisible()
  await page.getByRole('button', {name: 'Start writing'}).click()
}

// --- add: editor ----------------------------------------------------------------------------------------------------

/**
 * Picks an option in a select: a dropdown menu on desktop, a bottom sheet on a phone (neither sets `aria-expanded` on
 * the same element, so the test waits for the option itself). The combobox input is clicked with `force` (the field
 * covers it), which skips Playwright's "is it covered / has it settled" checks, so the field is first scrolled to the
 * middle of the screen (clear of the sticky action bar), and the click is repeated until the option shows.
 */
async function chooseFromSelect(page: Page, label: string, option: string) {
  const combobox = page.getByRole('combobox', {name: label})
  const choice = page.getByRole('option', {name: option})
  await expect(async () => {
    if (!(await choice.isVisible())) {
      await combobox.evaluate((el) => el.scrollIntoView({block: 'center'}))
      await combobox.click({force: true})
    }
    await expect(choice).toBeVisible({timeout: 1500})
  }).toPass({timeout: 10_000})
  await choice.click()
}

/** Fills the whole editor (the "Go straight to editor" path) with NEW_TIP. */
async function fillEditor(page: Page, overrides: Partial<typeof NEW_TIP> = {}) {
  const tip = {...NEW_TIP, ...overrides}
  await page.getByRole('textbox', {name: 'What problem are you solving?'}).fill(tip.title)
  await page.getByRole('button', {name: tip.tag, exact: true}).click()
  await page.getByRole('textbox', {name: 'Content'}).fill(tip.content)
  await page.getByRole('radio', {name: tip.skill}).check({force: true})
  await chooseFromSelect(page, 'Time Required', tip.time)
  await chooseFromSelect(page, 'Budget Impact', tip.budget)
  await page.getByRole('switch', {name: tip.safety}).click()
  await page.getByRole('textbox', {name: 'Search or add'}).last().fill(tip.material)
  await page.getByText(`Add “${tip.material}”`).click()
}

/** Adds a tip the quick way and returns once its detail page shows. */
async function publishViaEditor(page: Page, overrides: Partial<typeof NEW_TIP> = {}) {
  await gotoInApp(page, '/tips/add')
  await page.getByRole('button', {name: /Go straight to editor/}).click()
  await fillEditor(page, overrides)
  await page.getByRole('button', {name: /^Publish/}).click()
  await page.getByRole('dialog', {name: /Publish/}).getByRole('button', {name: /^Publish/}).click()
  await expectTipDetail(page, overrides.title ?? NEW_TIP.title)
}

async function expectNewTipDetails(page: Page) {
  await expect(page.getByText(NEW_TIP.content)).toBeVisible()
  await expect(page.getByRole('list', {name: 'Tags'}).getByText(NEW_TIP.tag)).toBeVisible()
  const details = page.getByRole('complementary', {name: 'More about this tip'})
  await expect(details.getByText(NEW_TIP.skill)).toBeVisible()
  await expect(details.getByText(NEW_TIP.time, {exact: true})).toBeVisible()
  await expect(details.getByText(NEW_TIP.budget, {exact: true})).toBeVisible()
  await expect(page.getByText(NEW_TIP.safety)).toBeVisible()
  await expect(page.getByRole('list', {name: 'Required Materials'}).getByText(NEW_TIP.material)).toBeVisible()
}

test.describe('add a tip', () => {
  for (const persona of TIP_CREATORS) {
    test.describe(`as ${persona}`, () => {
      test.beforeEach(async ({page}) => {
        await seedTips(page)
        await signInRequiringMember(page, persona)
      })

      test(`${persona} publishes a tip through the wizard and its detail page shows everything entered`, async ({page}) => {
        await page.goto('/tips/add')

        await completeWizard(page)
        // What was answered in the wizard arrives in the editor.
        await expect(page.getByRole('textbox', {name: 'What problem are you solving?'})).toHaveValue(NEW_TIP.title)
        await page.getByRole('textbox', {name: 'Content'}).fill(NEW_TIP.content)
        await page.getByRole('button', {name: /^Publish/}).click()
        await page.getByRole('dialog', {name: /Publish/}).getByRole('button', {name: /^Publish/}).click()

        await expectTipDetail(page, NEW_TIP.title)
        await expectNewTipDetails(page)
        const created = (await publishedTips(page)).find((tip) => tip.title === NEW_TIP.title)
        expect(created?.owner).toBe(OWNER[persona])
        // Worked out when publishing, stored on the tip and shown on its detail page.
        expect(created?.readingMinutes).toBe(1)
        await expect(page.getByText('1 min read')).toBeVisible()
      })

      test(`${persona} publishes a tip through "Go straight to editor": the detail page, the list, search, the tag filter and the profile show it`, async ({page}) => {
        await page.goto('/tips/add')
        await page.getByRole('button', {name: /Go straight to editor/}).click()

        await fillEditor(page)
        await page.getByRole('button', {name: /^Publish/}).click()
        await page.getByRole('dialog', {name: /Publish/}).getByRole('button', {name: /^Publish/}).click()

        await test.step('the detail page shows everything entered', async () => {
          await expectTipDetail(page, NEW_TIP.title)
          await expectNewTipDetails(page)
          // The author (or a moderator) manages their tip: the menu is there.
          await expect(page.getByRole('button', {name: 'More options'})).toBeVisible()
        })
        const tipPath = new URL(page.url()).pathname

        await test.step('the tip is in the tips list', async () => {
          await gotoInApp(page, '/tips')
          await expect(tipCard(page, new RegExp(NEW_TIP.title))).toBeVisible()
        })

        await test.step('search finds it by title; an unrelated search does not', async () => {
          const search = page.getByRole('textbox', {name: 'Search tips'})
          await search.fill('sponge dabbing')
          await expect(tipCard(page, new RegExp(NEW_TIP.title))).toBeVisible()
          await expect(tipCard(page, /Cosplayer sanding trick/)).toHaveCount(0)
          await search.fill('zzz-no-such-tip')
          await expect(page.getByText('No tips match your filters.')).toBeVisible()
          await expect(tipCard(page, new RegExp(NEW_TIP.title))).toHaveCount(0)
          await search.fill('')
        })

        await test.step('its tag filter lists it and hides tips with another tag', async () => {
          await page.getByRole('checkbox', {name: NEW_TIP.tag}).check({force: true})
          await expect(tipCard(page, new RegExp(NEW_TIP.title))).toBeVisible()
          await expect(tipCard(page, /Cosplayer sanding trick/)).toHaveCount(0)
        })

        await test.step("it is on the author's profile", async () => {
          const username = {user: 'cosplayer', moderator: 'moderator'}[persona]
          await gotoInApp(page, `/profile/@${username}`)
          // During the route change the list and the profile are both in the DOM: wait until the list's card is gone,
          // then the profile's own link is the only one left.
          await expect(tipCard(page, new RegExp(NEW_TIP.title))).toHaveCount(0)
          const entry = page.getByRole('link', {name: new RegExp(NEW_TIP.title)})
          await expect(entry).toHaveCount(1)
          await expect(entry).toBeVisible()
        })

        if (persona === 'user') {
          await test.step('no other member can edit or delete it, a moderator can manage it', async () => {
            await switchPersonaInApp(page, 'user2', tipPath)
            await expect(tipHeading(page, NEW_TIP.title)).toBeVisible()
            // Another member may only report it: no Edit or Delete in the menu.
            await page.getByRole('button', {name: 'More options'}).click()
            await expect(page.getByText('Report this tip', {exact: true})).toBeVisible()
            await expect(tipMenuEdit(page)).toHaveCount(0)
            await expect(tipMenuDelete(page)).toHaveCount(0)
            await page.keyboard.press('Escape')

            await switchPersonaInApp(page, 'moderator', tipPath)
            await expect(tipHeading(page, NEW_TIP.title)).toBeVisible()
            await expect(page.getByRole('button', {name: 'More options'})).toBeVisible()
          })
        }
      })

      test(`${persona} skipping the wizard keeps what was typed so far`, async ({page}) => {
        await page.goto('/tips/add')
        await page.getByRole('textbox', {name: 'Title'}).fill(NEW_TIP.title)
        await page.getByRole('button', {name: /Go straight to editor/}).click()

        await expect(page.getByRole('textbox', {name: 'What problem are you solving?'})).toHaveValue(NEW_TIP.title)
      })
    })
  }

  test('@smoke a user adds a tip and sees it in the list', async ({page}) => {
    await seedTips(page)
    await signInRequiringMember(page, 'user')
    await page.goto('/')
    await publishViaEditor(page, {title: 'Smoke test sealing tip'})
    await gotoInApp(page, '/tips')

    await expect(tipCard(page, /Smoke test sealing tip/)).toBeVisible()
  })

  test('the empty materials step offers None and continues to the summary', async ({page}) => {
    await seedTips(page)
    await signInRequiringMember(page, 'user')
    await page.goto('/tips/add')
    await answerWizardSteps(page, 7)
    await page.getByRole('button', {name: 'None', exact: true}).click()
    await expect(page.getByRole('heading', {name: 'Check your tip'})).toBeVisible()
  })

  test.describe('required fields', () => {
    test.beforeEach(async ({page}) => {
      await seedTips(page)
      await signInRequiringMember(page, 'user')
      await page.goto('/tips/add')
    })

    const wizardSteps = [
      {step: 1, error: 'Give your tip a title of at least 3 characters.'},
      {step: 2, error: 'Pick at least one tag.'},
      {step: 3, error: 'Choose a difficulty level to continue.'},
      {step: 4, error: 'Choose how long it takes to continue.'},
      {step: 5, error: 'Choose the budget impact to continue.'},
    ]
    for (const {step, error} of wizardSteps) {
      test(`wizard step ${step} will not continue without an answer and creates nothing`, async ({page}) => {
        await answerWizardSteps(page, step)
        await page.getByRole('button', {name: 'Next'}).click()

        // The same message is also kept by the steps that are not showing, so only count what is on screen.
        await expect(page.getByText(error).filter({visible: true}).first()).toBeVisible()
        await expect(page.getByText(`Step ${step} of 8`).filter({visible: true})).toBeVisible()
        expect(await mockRecords(page, 'Tip')).toHaveLength(2)
      })
    }

    test('wizard step 1 rejects a title that is too short', async ({page}) => {
      await page.getByRole('textbox', {name: 'Title'}).fill('ab')
      await page.getByRole('button', {name: 'Next'}).click()

      await expect(page.getByText('Give your tip a title of at least 3 characters.')).toBeVisible()
    })

    test('the editor will not publish an empty tip and creates nothing', async ({page}) => {
      await page.getByRole('button', {name: /Go straight to editor/}).click()
      await page.getByRole('button', {name: /^Publish/}).first().click()
      await page.getByRole('dialog', {name: /Publish/}).getByRole('button', {name: /^Publish/}).click()

      await expect(page.getByText('A title, content and skill level are needed to publish.')).toBeVisible()
      await expect(page.getByText('Give your tip a title of at least 3 characters.')).toBeVisible()
      await expect(page.getByText('Write the content of your tip.')).toBeVisible()
      await expect(page.getByText('Choose a difficulty level to continue.')).toBeVisible()
      await expect(page).toHaveURL('/tips/add')
      expect(await mockRecords(page, 'Tip')).toHaveLength(2)
    })

    test('the editor will not publish without content or skill level, and publishes nothing', async ({page}) => {
      await page.getByRole('button', {name: /Go straight to editor/}).click()
      await page.getByRole('textbox', {name: 'What problem are you solving?'}).fill('Only a title')
      await page.getByRole('button', {name: /^Publish/}).first().click()
      await page.getByRole('dialog', {name: /Publish/}).getByRole('button', {name: /^Publish/}).click()

      await expect(page.getByText('Write the content of your tip.')).toBeVisible()
      await expect(page.getByText('Choose a difficulty level to continue.')).toBeVisible()
      await expect(page).toHaveURL(/\/tips\/add$/)
      expect(await publishedTips(page)).toHaveLength(2)
    })

    test('the editor will not publish while "Other" safety warning has no text', async ({page}) => {
      await page.getByRole('button', {name: /Go straight to editor/}).click()
      await page.getByRole('textbox', {name: 'What problem are you solving?'}).fill('Tip with empty other')
      await page.getByRole('textbox', {name: 'Content'}).fill('Some content')
      await page.getByRole('radio', {name: 'Beginner'}).check({force: true})
      await page.getByRole('switch', {name: 'Other'}).click()
      await page.getByRole('button', {name: /^Publish/}).first().click()
      await page.getByRole('dialog', {name: /Publish/}).getByRole('button', {name: /^Publish/}).click()

      await expect(page.getByText("Describe the risk or switch 'Other' off").first()).toBeVisible()
      await expect(page).toHaveURL(/\/tips\/add$/)
      expect(await publishedTips(page)).toHaveLength(2)
    })
  })

  test('saving a draft keeps it out of the public list; only its author finds it under My Tips', async ({page}) => {
    await seedTips(page)
    await signInRequiringMember(page, 'user')
    await page.goto('/tips/add')
    await page.getByRole('button', {name: /Go straight to editor/}).click()
    await page.getByRole('textbox', {name: 'What problem are you solving?'}).fill('Half-finished draft idea')
    await page.getByRole('button', {name: 'Save Draft'}).first().click()
    await expect(page.getByText(/Draft saved at/).first()).toBeVisible() // the toast (the status line says the same)

    await gotoInApp(page, '/tips')
    await expect(tipCard(page, /Cosplayer sanding trick/)).toBeVisible()
    await expect(tipCard(page, /Half-finished draft idea/)).toHaveCount(0)

    await page.getByRole('checkbox', {name: 'My Tips'}).check({force: true})
    await expect(tipCard(page, /Half-finished draft idea/)).toBeVisible()
  })

  test.describe('who may not add a tip', () => {
    test('@smoke a guest is sent to the login page when adding a tip', async ({page}) => {
      await signInAsPersona(page, 'guest')
      await page.goto('/tips/add')

      await expect(page).toHaveURL(/\/login\?redirect=\/tips\/add/)
      await expect(page.getByRole('button', {name: 'Continue with Google'})).toBeVisible()
    })

    test('a guest does not get an Add Tip button on the tips list; a member does', async ({page}) => {
      await seedTips(page)
      await signInAsPersona(page, 'guest')
      await page.goto('/tips')
      await expect(tipCard(page, /Cosplayer sanding trick/)).toBeVisible()
      await expect(page.getByRole('link', {name: 'Add Tip'})).toHaveCount(0)

      await signInRequiringMember(page, 'user')
      await page.goto('/tips')
      await expect(page.getByRole('link', {name: 'Add Tip'})).toBeVisible()
    })

    test('after signing in, a guest who wanted to add a tip lands on the add page', async ({page}) => {
      await seedTips(page)
      await signInAsPersona(page, 'guest')
      await page.goto('/tips/add')
      await expect(page).toHaveURL(/\/login\?redirect=\/tips\/add/)

      await page.getByRole('textbox', {name: 'Username or email'}).fill('moderator')
      await page.getByRole('textbox', {name: 'Password'}).fill('Password123!')
      await page.getByRole('textbox', {name: 'Password'}).press('Enter')

      await expect(page).toHaveURL('/tips/add')
      await expect(page.getByRole('button', {name: /Go straight to editor/})).toBeVisible()
    })
  })
})

// --- edit + delete --------------------------------------------------------------------------------------------------

type TipActor = {persona: Persona; tip: typeof OWN_TIP; note: string}
// Who may edit/delete which tip: the author their own, a moderator anyone's.
const TIP_MANAGERS: TipActor[] = [
  {persona: 'user', tip: OWN_TIP, note: 'their own tip'},
  {persona: 'moderator', tip: OTHER_TIP, note: "someone else's tip"},
]
// Who may NOT edit/delete: a guest, another member (on a tip that is not theirs).
const TIP_OUTSIDERS: TipActor[] = [
  {persona: 'guest', tip: OWN_TIP, note: "a guest on a member's tip"},
  {persona: 'user2', tip: OWN_TIP, note: "another member on someone else's tip"},
  {persona: 'user', tip: OTHER_TIP, note: "a member on another member's tip"},
]

test.describe('edit and delete a tip', () => {
  for (const {persona, tip, note} of TIP_MANAGERS) {
    test.describe(`${persona} on ${note}`, () => {
      test.beforeEach(async ({page}) => {
        await seedTips(page)
        await signInRequiringMember(page, persona)
      })

      test('edits it and the change shows on the detail page and in the list', async ({page}) => {
        const newTitle = `${tip.title} revised`
        const newContent = 'Completely rewritten explanation.'
        await page.goto(`/tips/${tip.id}`)
        await openTipMenu(page)
        await tipMenuEdit(page).click()

        await expect(page).toHaveURL(`/tips/${tip.id}/edit`)
        // Deleting lives on the detail page, like stores: the editor has no Delete.
        await expect(page.getByRole('heading', {level: 1, name: 'Edit Tip'})).toBeVisible()
        await expect(page.getByRole('button', {name: 'Delete'})).toHaveCount(0)
        // The editor starts from what is saved
        await expect(page.getByRole('textbox', {name: 'What problem are you solving?'})).toHaveValue(tip.title as string)
        await page.getByRole('textbox', {name: 'What problem are you solving?'}).fill(newTitle)
        await page.getByRole('textbox', {name: 'Content'}).fill(newContent)
        await page.getByRole('button', {name: /^Publish/}).first().click()
        await page.getByRole('dialog', {name: /Publish/}).getByRole('button', {name: /^Publish/}).click()

        await expectTipDetail(page, newTitle)
        await expect(page.getByText(newContent)).toBeVisible()
        await expect(page.getByText(tip.content as string)).toHaveCount(0)

        await gotoInApp(page, '/tips')
        await expect(tipCard(page, new RegExp(`${tip.title} revised`))).toBeVisible()
        // One card per tip: the old title is not listed next to the new one
        await expect(tipCard(page, new RegExp(tip.title as string))).toHaveCount(1)
        // The tip keeps its author
        const stored = (await mockRecords(page, 'Tip')).find((t) => t.id === tip.id)
        expect(stored?.owner).toBe(tip.owner)
      })

      test('cancelling the delete confirmation keeps the tip; deleting after confirming removes it from the list and its address', async ({page}) => {
        await page.goto(`/tips/${tip.id}`)

        await test.step('cancelling the delete confirmation keeps the tip', async () => {
          await openTipMenu(page)
          await tipMenuDelete(page).click()
          await page.getByRole('dialog').getByRole('button', {name: 'Cancel'}).click()

          await expect(page.getByRole('dialog')).toHaveCount(0)
          await expect(page).toHaveURL(`/tips/${tip.id}`)
          await expect(tipHeading(page, tip.title as string)).toBeVisible()
          expect((await mockRecords(page, 'Tip')).some((t) => t.id === tip.id)).toBe(true)
          // The menu the dialog was opened from may still be open: close it, so the next click on "More options" opens it again.
          await page.keyboard.press('Escape')
          await expect(tipMenuDelete(page)).toBeHidden()
        })

        await test.step('confirming deletes it: it is gone from the list and its address', async () => {
          await openTipMenu(page)
          await tipMenuDelete(page).click()
          await expect(page.getByText('Are you sure you want to delete this tip?')).toBeVisible()
          await page.getByRole('dialog').getByRole('button', {name: 'Delete'}).click()

          await expect(page).toHaveURL('/tips')
          await expect(page.getByText('Tip deleted successfully')).toBeVisible()
          await expect(tipCard(page, new RegExp(tip.title as string))).toHaveCount(0)
          // The other seeded tip is untouched
          const remaining = (tip.id === OWN_TIP.id ? OTHER_TIP : OWN_TIP).title as string
          await expect(tipCard(page, new RegExp(remaining))).toBeVisible()

          await gotoInApp(page, `/tips/${tip.id}`)
          await expect(page.getByRole('heading', {name: 'Page not found'})).toBeVisible()
          await expect(tipHeading(page, tip.title as string)).toHaveCount(0)
        })
      })
    })
  }

  for (const {persona, tip, note} of TIP_OUTSIDERS) {
    test.describe(`${persona} is stopped on ${note}`, () => {
      test.beforeEach(async ({page}) => {
        await seedTips(page)
        await signInAsPersona(page, persona)
      })

      test('the detail page offers no Edit or Delete, and the edit address does not open the editor', async ({page}) => {
        await test.step('the detail page offers no Edit or Delete', async () => {
          await page.goto(`/tips/${tip.id}`)

          await expect(tipHeading(page, tip.title as string)).toBeVisible()
          // The menu only offers to report the tip (see mock-tip-feedback.spec.ts), never Edit or Delete. A guest is not
          // offered Report either, so the page shows no menu at all.
          if (persona === 'guest') {
            await expect(page.getByRole('button', {name: 'More options'})).toHaveCount(0)
          } else {
            await page.getByRole('button', {name: 'More options'}).click()
            await expect(page.getByText('Report this tip', {exact: true})).toBeVisible()
            await expect(tipMenuEdit(page)).toHaveCount(0)
            await expect(tipMenuDelete(page)).toHaveCount(0)
          }
        })

        await test.step('the edit address does not open the editor', async () => {
          await page.goto(`/tips/${tip.id}/edit`)

          if (persona === 'guest') {
            await expect(page).toHaveURL(new RegExp(`/login\\?redirect=/tips/${tip.id}/edit`))
          } else {
            // A member without the right is turned away: either the 403 page or back to the tip, never the editor.
            await expect(page).not.toHaveURL(/\/edit$/)
          }
          await expect(page.getByRole('button', {name: /^Publish/})).toHaveCount(0)
          await expect(page.getByRole('button', {name: 'Save Draft'})).toHaveCount(0)
          expect((await mockRecords(page, 'Tip')).find((t) => t.id === tip.id)?.title).toBe(tip.title)
        })
      })
    })
  }

  test('a member who is not the author is sent to /403 from the edit address', async ({page}) => {
    await seedTips(page)
    await signInRequiringMember(page, 'user2')
    await page.goto(`/tips/${OWN_TIP.id}/edit`)

    await expect(page).toHaveURL('/403')
  })

  test('a tip someone else saved as a draft is invisible: no list entry, no detail page', async ({page}) => {
    const draft = tipRecord({id: 'tip-draft', title: 'Secret unfinished draft', owner: OWNER.user, published: false})
    await seedTips(page, {}, [OWN_TIP, draft])

    for (const persona of ['guest', 'user2'] as const) {
      await signInAsPersona(page, persona)
      await page.goto('/tips')
      await expect(tipCard(page, /Cosplayer sanding trick/)).toBeVisible()
      await expect(tipCard(page, /Secret unfinished draft/)).toHaveCount(0)

      // Same as a store that is not published: the address stays, the page says it is not there.
      await page.goto('/tips/tip-draft')
      await expect(page.getByRole('heading', {name: 'Page not found'})).toBeVisible()
      await expect(page).toHaveURL('/tips/tip-draft')
      await expect(tipHeading(page, 'Secret unfinished draft')).toHaveCount(0)
    }
  })

  test('the author can open their own draft, marked as draft', async ({page}) => {
    const draft = tipRecord({id: 'tip-draft', title: 'Secret unfinished draft', owner: OWNER.user, published: false})
    await seedTips(page, {}, [OWN_TIP, draft])
    await signInRequiringMember(page, 'user')
    await page.goto('/tips/tip-draft')

    await expect(tipHeading(page, 'Secret unfinished draft')).toBeVisible()
    await expect(page.getByText('Draft', {exact: true}).first()).toBeVisible()
  })
})

// --- comments -------------------------------------------------------------------------------------------------------

const TIP_PATH = `/tips/${OTHER_TIP.id}`
const BY_USER = commentRecord({id: 'c-user', content: 'Cosplayer thinks this works great', owner: OWNER.user, tipId: OTHER_TIP.id})
const BY_USER2 = commentRecord({id: 'c-user2', content: 'Maker agrees with the shading', owner: OWNER.user2, tipId: OTHER_TIP.id})
const COMMENTS = [BY_USER, BY_USER2]

const commentHeading = (page: Page, count: number) => page.getByRole('heading', {name: `Comments (${count})`})

test.describe('comments on a tip', () => {
  const COMMENTERS = [
    {persona: 'user', author: 'Cosplayer'},
    {persona: 'moderator', author: 'Moderator'},
    {persona: 'admin', author: 'Admin'},
  ] as const satisfies readonly {persona: Persona; author: string}[]

  for (const {persona, author} of COMMENTERS) {
    test.describe(`as ${persona}`, () => {
      test.beforeEach(async ({page}) => {
        await seedTips(page, {Comment: COMMENTS})
        await signInRequiringMember(page, persona, true) // posting needs the User group, moderators included
        await page.goto(TIP_PATH)
        await expect(commentHeading(page, 2)).toBeVisible()
      })

      test(`${persona} posts a comment: it appears at once with its author and the count goes up`, async ({page}) => {
        await postComment(page, 'Brand new remark about contouring')

        const posted = commentBody(page, 'Brand new remark about contouring')
        await expect(posted).toBeVisible()
        await expect(posted.getByRole('link', {name: author, exact: true})).toBeVisible()
        await expect(commentHeading(page, 3)).toBeVisible()
        const stored = (await mockRecords(page, 'Comment')).find((c) => c.content === 'Brand new remark about contouring')
        expect(stored).toMatchObject({tipId: OTHER_TIP.id, owner: OWNER[persona]})
      })

      test(`${persona} tags a comment as a question and it shows that type`, async ({page}) => {
        await page.getByText('Question', {exact: true}).click() // the comment-type chips carry no role
        await postComment(page, 'Which brush size did you use?')

        await expect(commentBody(page, 'Which brush size did you use?').getByText('Question')).toBeVisible()
      })

      test(`${persona} replies to a comment and the reply shows under it`, async ({page}) => {
        await commentBody(page, BY_USER2.content as string).getByRole('button', {name: 'Reply'}).click()
        await page.getByRole('textbox', {name: 'Write a reply…'}).fill('Thanks, glad it helps')
        await page.getByRole('button', {name: 'Post Reply'}).click()

        const reply = commentBody(page, 'Thanks, glad it helps')
        await expect(reply).toBeVisible()
        await expect(reply.getByRole('link', {name: author, exact: true})).toBeVisible()
        await expect(commentHeading(page, 3)).toBeVisible()
        const stored = (await mockRecords(page, 'Comment')).find((c) => c.content === 'Thanks, glad it helps')
        expect(stored?.parentCommentId).toBe(BY_USER2.id)
      })

      test(`${persona} cannot post an empty comment`, async ({page}) => {
        await page.getByRole('textbox', {name: 'Add your thoughts...'}).click()
        await expect(page.getByRole('button', {name: 'Post Comment'})).toBeDisabled()
        expect(await mockRecords(page, 'Comment')).toHaveLength(2)
      })
    })
  }

  test.describe('own comment', () => {
    test.beforeEach(async ({page}) => {
      await seedTips(page, {Comment: COMMENTS})
      await signInRequiringMember(page, 'user')
      await page.goto(TIP_PATH)
      await expect(commentHeading(page, 2)).toBeVisible()
    })

    test('the author edits it and it shows the new text marked as edited', async ({page}) => {
      const own = commentBody(page, BY_USER.content as string)
      await expect(own.getByText('(edited)')).toHaveCount(0)
      await clickCommentAction(own, 'Edit')
      await page.getByRole('textbox', {name: 'Edit your comment…'}).fill('Changed my mind about this')
      await page.getByRole('button', {name: 'Save'}).click()

      const edited = commentBody(page, 'Changed my mind about this')
      await expect(edited).toBeVisible()
      await expect(edited.getByText('(edited)')).toBeVisible()
      await expect(commentBody(page, BY_USER.content as string)).toHaveCount(0)
      const stored = (await mockRecords(page, 'Comment')).find((c) => c.id === BY_USER.id)
      expect(stored?.content).toBe('Changed my mind about this')
    })

    test('the author deletes it after confirming and it stays as a [deleted] placeholder, anonymised', async ({page}) => {
      await clickCommentAction(commentBody(page, BY_USER.content as string), /^Delete/)
      await expect(page.getByText('Delete this comment? This cannot be undone.')).toBeVisible()
      await page.getByRole('dialog').getByRole('button', {name: 'Delete'}).click()

      await expect(commentBody(page, BY_USER.content as string)).toHaveCount(0)
      await expect(page.getByText('[This comment was deleted]')).toBeVisible()
      // The placeholder no longer counts; the other member's comment is untouched.
      await expect(commentHeading(page, 1)).toBeVisible()
      await expect(commentBody(page, BY_USER2.content as string)).toBeVisible()
      // The row is kept (so the thread keeps its shape) but holds no text and no author any more.
      const stored = (await mockRecords(page, 'Comment')).find((c) => c.id === BY_USER.id)
      expect(stored).toMatchObject({deleted: true, content: ''})
      expect(stored?.owner).toBeUndefined()
    })

    test('cancelling the delete confirmation keeps the comment', async ({page}) => {
      await clickCommentAction(commentBody(page, BY_USER.content as string), /^Delete/)
      await page.getByRole('dialog').getByRole('button', {name: 'Cancel'}).click()

      await expect(page.getByRole('dialog')).toHaveCount(0)
      await expect(commentBody(page, BY_USER.content as string)).toBeVisible()
      await expect(commentHeading(page, 2)).toBeVisible()
    })

    test('deleting a comment that has replies leaves a "deleted" placeholder and keeps the reply', async ({page}) => {
      await commentBody(page, BY_USER.content as string).getByRole('button', {name: 'Reply'}).click()
      await page.getByRole('textbox', {name: 'Write a reply…'}).fill('A reply to my own comment')
      await page.getByRole('button', {name: 'Post Reply'}).click()
      await expect(commentBody(page, 'A reply to my own comment')).toBeVisible()

      await clickCommentAction(commentBody(page, BY_USER.content as string), /^Delete/)
      await page.getByRole('dialog').getByRole('button', {name: 'Delete'}).click()

      await expect(page.getByText('[This comment was deleted]')).toBeVisible()
      await expect(page.getByText(BY_USER.content as string)).toHaveCount(0)
      await expect(commentBody(page, 'A reply to my own comment')).toBeVisible()
    })
  })

  // Who sees which controls on a member's comment (BY_USER): the author and moderators/admins may edit + delete,
  // another member may only reply, a guest may do nothing.
  const COMMENT_CONTROLS = [
    {persona: 'guest', edit: false, del: false, reply: false},
    {persona: 'user2', edit: false, del: false, reply: true},
    {persona: 'user', edit: true, del: true, reply: true},
    {persona: 'moderator', edit: true, del: true, reply: true},
    {persona: 'admin', edit: true, del: true, reply: true},
  ] as const satisfies readonly {persona: Persona; edit: boolean; del: boolean; reply: boolean}[]

  for (const {persona, edit, del, reply} of COMMENT_CONTROLS) {
    test(`${persona} ${edit ? 'sees' : 'does not see'} Edit and Delete on a member's comment${reply ? ', and can reply' : ''}`, async ({page}) => {
      await seedTips(page, {Comment: COMMENTS})
      await signInRequiringMember(page, persona)
      await page.goto(TIP_PATH)

      const body = commentBody(page, BY_USER.content as string)
      await expect(body).toBeVisible() // everyone can read it
      expect(await hasCommentAction(body, 'Edit')).toBe(edit)
      expect(await hasCommentAction(body, /^Delete/)).toBe(del)
      await expect(body.getByRole('button', {name: 'Reply'})).toHaveCount(reply ? 1 : 0)
    })
  }

  test('user2 sees Edit and Delete on their own comment only, not on the other member\'s', async ({page}) => {
    await seedTips(page, {Comment: COMMENTS})
    await signInRequiringMember(page, 'user2')
    await page.goto(TIP_PATH)

    const own = commentBody(page, BY_USER2.content as string)
    const other = commentBody(page, BY_USER.content as string)
    await expect(own).toBeVisible()
    await expect(other).toBeVisible()
    // The actions render a moment after the comment text: wait until the own card has any (inline or in "More actions").
    await expect(own.getByRole('button', {name: /^(Edit|More actions|Meer acties)$/}).first()).toBeVisible()
    expect(await hasCommentAction(own, 'Edit')).toBe(true)
    expect(await hasCommentAction(own, /^Delete/)).toBe(true)
    expect(await hasCommentAction(other, 'Edit')).toBe(false)
    expect(await hasCommentAction(other, /^Delete/)).toBe(false)
  })

  test.describe('a moderator on a member\'s comment', () => {
    test.beforeEach(async ({page}) => {
      await seedTips(page, {Comment: COMMENTS})
      await signInRequiringMember(page, 'moderator')
      await page.goto(TIP_PATH)
      await expect(commentHeading(page, 2)).toBeVisible()
    })

    test('deletes it after confirming: it stays as [deleted], anonymised, and the deletion is audited', async ({page}) => {
      await clickCommentAction(commentBody(page, BY_USER.content as string), /^Delete/)
      await page.getByRole('dialog').getByRole('button', {name: 'Delete'}).click()

      await expect(commentBody(page, BY_USER.content as string)).toHaveCount(0)
      await expect(page.getByText('[This comment was deleted]')).toBeVisible()
      await expect(commentHeading(page, 1)).toBeVisible()
      const stored = (await mockRecords(page, 'Comment')).find((c) => c.id === BY_USER.id)
      expect(stored).toMatchObject({deleted: true, content: ''})
      expect(stored?.owner).toBeUndefined()
      // The original author and text survive only in the audit trail.
      const audit = (await mockRecords(page, 'AuditLog')).find((row) => row.entityId === BY_USER.id)
      expect(audit).toMatchObject({action: 'soft_delete', targetUserId: OWNER.user, oldValue: BY_USER.content})
    })

    test('edits it, and it stays the member\'s comment', async ({page}) => {
      await clickCommentAction(commentBody(page, BY_USER.content as string), 'Edit')
      await page.getByRole('textbox', {name: 'Edit your comment…'}).fill('Moderated wording')
      await page.getByRole('button', {name: 'Save'}).click()

      await expect(commentBody(page, 'Moderated wording')).toBeVisible()
      const stored = (await mockRecords(page, 'Comment')).find((c) => c.id === BY_USER.id)
      expect(stored).toMatchObject({content: 'Moderated wording', owner: OWNER.user})
    })
  })

  test.describe('a guest', () => {
    test.beforeEach(async ({page}) => {
      await seedTips(page, {Comment: COMMENTS})
      await signInAsPersona(page, 'guest')
      await page.goto(TIP_PATH)
      await expect(commentHeading(page, 2)).toBeVisible()
    })

    test('reads the comments but gets a sign-in prompt instead of an editor', async ({page}) => {
      await expect(commentBody(page, BY_USER.content as string)).toBeVisible()
      await expect(commentBody(page, BY_USER2.content as string)).toBeVisible()
      await expect(page.getByRole('textbox', {name: 'Add your thoughts...'})).toHaveCount(0)
      await expect(page.getByRole('button', {name: 'Post Comment'})).toBeDisabled()
      await expect(page.getByRole('link', {name: 'Sign in to join the conversation'})).toBeVisible()
    })

    test('the sign-in prompt leads to the login page', async ({page}) => {
      await page.getByRole('link', {name: 'Sign in to join the conversation'}).click()

      await expect(page).toHaveURL(/\/login/)
    })
  })
})

// --- votes ----------------------------------------------------------------------------------------------------------

const workedButton = (page: Page, count: number) => page.getByRole('button', {name: `Worked for me! (${count})`})
const didNotWorkButton = (page: Page, count: number) => page.getByRole('button', {name: `Didn't work (${count})`})

test.describe('votes on a tip', () => {
  const OTHERS_VOTE = {id: 'vote-other', tipId: OTHER_TIP.id, value: 1, owner: OWNER.user2, createdAt: '2026-01-10T12:00:00.000Z', updatedAt: '2026-01-10T12:00:00.000Z'}

  for (const persona of ['user', 'moderator'] as const) {
    test.describe(`as ${persona}`, () => {
      test.beforeEach(async ({page}) => {
        await seedTips(page, {Vote: [OTHERS_VOTE]})
        await signInAsPersona(page, persona)
        await page.goto(TIP_PATH)
        await expect(workedButton(page, 1)).toBeEnabled()
      })

      test(`${persona} votes "Worked for me" and the count goes up; voting again takes it back`, async ({page}) => {
        await workedButton(page, 1).click()
        await expect(workedButton(page, 2)).toBeVisible()
        await expect(didNotWorkButton(page, 0)).toBeVisible()
        expect((await mockRecords(page, 'Vote')).filter((v) => v.owner === OWNER[persona])).toHaveLength(1)

        await workedButton(page, 2).click()
        await expect(workedButton(page, 1)).toBeVisible()
        expect((await mockRecords(page, 'Vote')).filter((v) => v.owner === OWNER[persona])).toHaveLength(0)
      })

      test(`${persona} changes a "Worked for me" vote to "Didn't work": one vote moves from one count to the other`, async ({page}) => {
        await workedButton(page, 1).click()
        await expect(workedButton(page, 2)).toBeVisible()

        await didNotWorkButton(page, 0).click()
        await expect(didNotWorkButton(page, 1)).toBeVisible()
        await expect(workedButton(page, 1)).toBeVisible()
        const mine = (await mockRecords(page, 'Vote')).filter((v) => v.owner === OWNER[persona])
        expect(mine).toHaveLength(1)
        expect(mine[0]?.value).toBe(-1)
      })

      test(`${persona}'s vote is still there after leaving the tip and coming back`, async ({page}) => {
        await didNotWorkButton(page, 0).click()
        await expect(didNotWorkButton(page, 1)).toBeVisible()

        await gotoInApp(page, '/tips')
        await gotoInApp(page, TIP_PATH)

        await expect(didNotWorkButton(page, 1)).toBeVisible()
        await expect(workedButton(page, 1)).toBeVisible()
      })
    })
  }

  test('a guest sees the counts but cannot vote and is pointed to sign in', async ({page}) => {
    await seedTips(page, {Vote: [OTHERS_VOTE]})
    await signInAsPersona(page, 'guest')
    await page.goto(TIP_PATH)

    await expect(workedButton(page, 1)).toBeDisabled()
    await expect(didNotWorkButton(page, 0)).toBeDisabled()
    await expect(page.getByRole('link', {name: 'Sign in to vote'})).toBeVisible()
    expect(await mockRecords(page, 'Vote')).toHaveLength(1)
  })

  test('a signed-in member is not shown the sign-in hint', async ({page}) => {
    await seedTips(page, {Vote: [OTHERS_VOTE]})
    await signInAsPersona(page, 'user')
    await page.goto(TIP_PATH)

    await expect(workedButton(page, 1)).toBeEnabled()
    await expect(page.getByRole('link', {name: 'Sign in to vote'})).toHaveCount(0)
  })

  test('one member\'s vote does not count as another member\'s: user2 can still vote after user did', async ({page}) => {
    await seedTips(page)
    await signInAsPersona(page, 'user')
    await page.goto(TIP_PATH)
    await workedButton(page, 0).click()
    await expect(workedButton(page, 1)).toBeVisible()

    await switchPersonaInApp(page, 'user2', TIP_PATH)
    await expect(workedButton(page, 1)).toBeEnabled()
    await workedButton(page, 1).click()
    await expect(workedButton(page, 2)).toBeVisible()
    expect(await mockRecords(page, 'Vote')).toHaveLength(2)
  })
})

// --- favourites -----------------------------------------------------------------------------------------------------

test.describe('favourite tips', () => {
  const favouriteButton = (page: Page) => page.getByRole('button', {name: /^(Add to|Remove from) Favourites$/})

  test.describe('a member', () => {
    test.beforeEach(async ({page}) => {
      await seedTips(page)
      await signInAsPersona(page, 'user')
    })

    test('favourites a tip, finds it under My Favourites, and removes it again', async ({page}) => {
      await page.goto(TIP_PATH)
      await expect(favouriteButton(page)).toHaveAccessibleName('Add to Favourites')
      await expect(favouriteButton(page)).toBeEnabled()
      await favouriteButton(page).click()
      await expect(favouriteButton(page)).toHaveAccessibleName('Remove from Favourites')
      await expect(favouriteButton(page)).toHaveAttribute('aria-pressed', 'true')
      expect(await mockRecords(page, 'TipFavourite')).toMatchObject([{tipId: OTHER_TIP.id, owner: OWNER.user}])

      // Only the favourite shows under the filter
      await gotoInApp(page, '/tips')
      await page.getByRole('checkbox', {name: 'My Favourites'}).check({force: true})
      await expect(tipCard(page, new RegExp(OTHER_TIP.title as string))).toBeVisible()
      await expect(tipCard(page, new RegExp(OWN_TIP.title as string))).toHaveCount(0)

      // Un-favouriting takes it out of the view
      await gotoInApp(page, TIP_PATH)
      await expect(favouriteButton(page)).toHaveAccessibleName('Remove from Favourites')
      await favouriteButton(page).click()
      await expect(favouriteButton(page)).toHaveAccessibleName('Add to Favourites')
      await expect(favouriteButton(page)).toHaveAttribute('aria-pressed', 'false')
      expect(await mockRecords(page, 'TipFavourite')).toHaveLength(0)

      await gotoInApp(page, '/tips')
      await page.getByRole('checkbox', {name: 'My Favourites'}).check({force: true})
      await expect(tipCard(page, new RegExp(OTHER_TIP.title as string))).toHaveCount(0)
    })

    test('does not see tips only someone else favourited under My Favourites', async ({page}) => {
      await seedTips(page, {TipFavourite: [{id: 'fav-1', tipId: OTHER_TIP.id, owner: OWNER.user2, createdAt: '2026-01-10T12:00:00.000Z', updatedAt: '2026-01-10T12:00:00.000Z'}]})
      await page.goto('/tips')
      await page.getByRole('checkbox', {name: 'My Favourites'}).check({force: true})

      await expect(tipCard(page, new RegExp(OTHER_TIP.title as string))).toHaveCount(0)
      await page.goto(TIP_PATH)
      await expect(favouriteButton(page)).toHaveAccessibleName('Add to Favourites')
    })
  })

  test('a guest cannot favourite: no favourite button on the tip, no My Favourites filter in the list', async ({page}) => {
    await seedTips(page)
    await signInAsPersona(page, 'guest')
    await page.goto(TIP_PATH)
    await expect(tipHeading(page, OTHER_TIP.title as string)).toBeVisible()
    await expect(favouriteButton(page)).toHaveCount(0)

    await page.goto('/tips')
    await expect(tipCard(page, new RegExp(OTHER_TIP.title as string))).toBeVisible()
    await expect(page.getByRole('checkbox', {name: 'My Favourites'})).toHaveCount(0)
    expect(await mockRecords(page, 'TipFavourite')).toHaveLength(0)
  })
})
