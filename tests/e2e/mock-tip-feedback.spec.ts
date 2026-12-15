import {expect, test} from './fixtures/mock-mode'
import type {Locator, Page} from '@playwright/test'
import {gotoInApp, OWNER, seedTips, switchPersonaInApp, tipRecord} from './helpers/contributeTips'
import {signInAsPersona, type Persona} from './helpers/personas'
import {mockRows} from './helpers/storeLocations'

/**
 * Reports on a tip, end to end (`brainstorms/2026-12-05-reporting-tips-and-comments.md`): the report dialog, one open report
 * per person, the person's own list, and the moderators' queue where a report is dismissed or confirmed with no action or
 * with a reason that takes the tip offline.
 *
 * Who may do what: any signed-in member reports a published tip they did not write (a guest is asked to sign in; the author
 * has no button); ONLY moderators and admins decide, so the author of the tip never sees that a report was filed; the person
 * who reported hears the outcome, and the author only hears that a moderator took the tip offline, with the reason.
 *
 * A full page load wipes the in-memory mock: every flow signs in once and then stays in the page (`gotoInApp` /
 * `switchPersonaInApp`). Toasts are not asserted: a queued notification toast can cover them.
 */

const STAMP = '2026-03-01T10:00:00.000Z'
const ADMIN_PAGE = '/admin/feedback'

type Rec = Record<string, unknown>

/** Written by `cosplayer` (persona `user`). */
const MINE = {id: 'tip-mine', title: 'Cosplayer foam trick'} as const
/** Written by `maker2` (persona `user2`). */
const THEIRS = {id: 'tip-theirs', title: 'Maker contour shading'} as const
/** Not published: only its author and staff can open it. */
const OFFLINE = {id: 'tip-offline', title: 'Hidden glue guide'} as const

const tip = (place: {id: string; title: string}, owner: string, extra: Rec = {}): Rec => tipRecord({id: place.id, title: place.title, owner, ...extra})

const report = (id: string, tipId: string, owner: string, reason: string, extra: Rec = {}): Rec =>
  ({id, targetModule: 'Tip', targetId: tipId, reason, status: 'open', owner, createdAt: STAMP, updatedAt: STAMP, ...extra})

async function seedFeedback(page: Page, extra: Record<string, Rec[]> = {}, tips: Rec[] = [tip(MINE, OWNER.user), tip(THEIRS, OWNER.user2)]) {
  await seedTips(page, {Report: [], Suggestion: [], Draft: [], Vote: [], ...extra}, tips)
}

// --- what the person sees ------------------------------------------------------------------------------------------

const heading = (page: Page, name: string) => page.getByRole('heading', {level: 1, name})
const myCard = (page: Page) => page.getByRole('region', {name: 'Your reports and suggestions', exact: true})
const waitingCard = (page: Page) => page.getByRole('region', {name: 'Reports and suggestions', exact: true})
const rowWith = (scope: Locator, text: string | RegExp) => scope.getByRole('listitem').filter({hasText: text})
const queueRows = (page: Page) => page.locator('main').getByRole('listitem').filter({hasText: 'Tip report'})
const reportDialog = (page: Page) => page.getByRole('dialog', {name: 'Report this tip'})
const moreOptions = (page: Page) => page.getByRole('button', {name: 'More options'})

/** Opens the "More options" menu and presses "Report this tip". */
async function pressReport(page: Page) {
  await moreOptions(page).click()
  await page.getByText('Report this tip', {exact: true}).last().click()
}

/** Signs in without a reload (a guest loads the page) and opens a tip, waiting for its title. */
async function openTipAs(page: Page, persona: Persona, place: {id: string; title: string}) {
  if (persona === 'guest') await page.goto(`/tips/${place.id}`)
  else {
    await signInAsPersona(page, persona)
    await gotoInApp(page, `/tips/${place.id}`)
  }
  await expect(page.getByRole('heading', {level: 1})).toHaveCount(1)
  await expect(heading(page, place.title)).toBeVisible()
}

/** Presses a radio by its words (the real input is covered by its label) and waits until it is checked. */
async function pick(scope: Locator, label: string) {
  await scope.getByText(label, {exact: true}).click()
  await expect(scope.getByRole('radio', {name: label})).toBeChecked()
}

async function sendReport(page: Page, reason: string, note?: string) {
  await pressReport(page)
  const dialog = reportDialog(page)
  await expect(dialog.getByRole('button', {name: 'Send report'})).toBeDisabled()
  await pick(dialog, reason)
  if (note) await dialog.getByRole('textbox', {name: 'Note (optional)'}).fill(note)
  await dialog.getByRole('button', {name: 'Send report'}).click()
  return dialog
}

const liveTip = async (page: Page, id: string) => (await mockRows(page, 'Tip')).find((row) => row.id === id)!
const notificationsOf = async (page: Page, owner: string, type: string) =>
  (await mockRows(page, 'Notification')).filter((row) => row.owner === owner && row.type === type)

// =====================================================================================================================

test.describe('a guest and the report button', () => {
  test('a guest is not offered "Report this tip" @smoke', async ({page}) => {
    await seedFeedback(page)
    await openTipAs(page, 'guest', THEIRS)

    await expect(moreOptions(page)).toHaveCount(0)
    await expect(page.getByText('Report this tip', {exact: true})).toHaveCount(0)
  })
})

test.describe('reporting a tip', () => {
  test('a member reports a tip with a note: it waits in their own list and nothing changes for readers', async ({page}) => {
    await seedFeedback(page)
    await openTipAs(page, 'user', THEIRS)
    await expect(myCard(page)).toHaveCount(0)

    await sendReport(page, 'Dangerous advice', 'Do not use that solvent indoors')

    await expect(reportDialog(page)).toHaveCount(0)
    await expect(rowWith(myCard(page), 'Dangerous advice')).toContainText('Waiting for an answer')
    const [saved] = await mockRows(page, 'Report')
    expect(saved).toMatchObject({targetModule: 'Tip', targetId: THEIRS.id, reason: 'dangerous', note: 'Do not use that solvent indoors', status: 'open', owner: OWNER.user})
    // A report hides nothing by itself.
    expect((await liveTip(page, THEIRS.id)).published).toBe(true)
  })

  test('every reason of a tip is offered, and nothing about duplicates or suggested edits', async ({page}) => {
    await seedFeedback(page)
    await openTipAs(page, 'user', THEIRS)

    await pressReport(page)

    const dialog = reportDialog(page)
    for (const label of ['Spam or advertising', 'Wrong or misleading', 'Dangerous advice', 'Copied or stolen', 'Something else']) {
      await expect(dialog.getByRole('radio', {name: label})).toBeVisible()
    }
    await expect(dialog.getByRole('radio')).toHaveCount(5)
    await expect(page.getByText('Suggest a change', {exact: true})).toHaveCount(0)
  })

  test('the author of a tip has no report button on their own tip', async ({page}) => {
    await seedFeedback(page)
    await openTipAs(page, 'user', MINE)

    await moreOptions(page).click()
    await expect(page.getByText('Report this tip', {exact: true})).toHaveCount(0)
    await expect(myCard(page)).toHaveCount(0)
  })

  test('a second report of the same tip by the same person is refused with its own text', async ({page}) => {
    await seedFeedback(page)
    await openTipAs(page, 'user', THEIRS)
    await sendReport(page, 'Spam or advertising')
    await expect(rowWith(myCard(page), 'Spam or advertising')).toBeVisible()

    await pressReport(page)
    const dialog = reportDialog(page)
    await pick(dialog, 'Wrong or misleading')
    await dialog.getByRole('button', {name: 'Send report'}).click()

    await expect(dialog.getByRole('alert')).toContainText('You already reported this. Wait for a moderator to decide first.')
    expect(await mockRows(page, 'Report')).toHaveLength(1)
  })

  test('somebody else can report the same tip, and the author is not told about either report', async ({page}) => {
    await seedFeedback(page, {Report: [report('r1', THEIRS.id, OWNER.user, 'spam')]})
    await openTipAs(page, 'moderator', THEIRS)
    // The moderator is staff, not the author: they may report too, and then the second report exists.
    await sendReport(page, 'Copied or stolen')

    expect(await mockRows(page, 'Report')).toHaveLength(2)
    expect(await notificationsOf(page, OWNER.user2, 'reportFiled')).toHaveLength(0)
    expect(await notificationsOf(page, OWNER.user2, 'reportReceived')).toHaveLength(0)
  })

  test('cancelling the dialog sends nothing', async ({page}) => {
    await seedFeedback(page)
    await openTipAs(page, 'user', THEIRS)
    await pressReport(page)
    await pick(reportDialog(page), 'Spam or advertising')

    await reportDialog(page).getByRole('button', {name: 'Cancel'}).click()

    await expect(reportDialog(page)).toHaveCount(0)
    expect(await mockRows(page, 'Report')).toHaveLength(0)
  })

  test('a tip that is not published cannot be reported: readers cannot even open it', async ({page}) => {
    await seedFeedback(page, {}, [tip(OFFLINE, OWNER.user2, {published: false})])
    await signInAsPersona(page, 'user')
    await gotoInApp(page, `/tips/${OFFLINE.id}`)

    await expect(page.getByRole('heading', {level: 1, name: 'Page not found'})).toBeVisible()
    await expect(moreOptions(page)).toHaveCount(0)
  })

  test('the person can withdraw a waiting report, and may report again afterwards', async ({page}) => {
    await seedFeedback(page)
    await openTipAs(page, 'user', THEIRS)
    await sendReport(page, 'Spam or advertising')

    await myCard(page).getByRole('button', {name: 'Withdraw'}).click()

    await expect(myCard(page)).toHaveCount(0)
    expect(await mockRows(page, 'Report')).toHaveLength(0)
    await sendReport(page, 'Wrong or misleading')
    expect(await mockRows(page, 'Report')).toHaveLength(1)
  })
})

test.describe('who sees and decides the reports on a tip', () => {
  test('the author does not see the open reports on their own tip, and no staff card either', async ({page}) => {
    await seedFeedback(page, {Report: [report('r1', MINE.id, OWNER.user2, 'spam', {note: 'Looks like advertising'})]})
    await openTipAs(page, 'user', MINE)

    await expect(waitingCard(page)).toHaveCount(0)
    await expect(page.getByText('Looks like advertising')).toHaveCount(0)
  })

  test('a member who did not write the tip sees neither the waiting card nor other people\'s reports', async ({page}) => {
    await seedFeedback(page, {Report: [report('r1', THEIRS.id, OWNER.user2, 'spam', {note: 'Looks like advertising'})]})
    await openTipAs(page, 'user', THEIRS)

    await expect(waitingCard(page)).toHaveCount(0)
    await expect(myCard(page)).toHaveCount(0)
    await expect(page.getByText('Looks like advertising')).toHaveCount(0)
  })

  for (const staff of ['moderator', 'admin'] as const) {
    test(`${staff} sees the waiting reports on the tip page and decides there`, async ({page}) => {
      await seedFeedback(page, {Report: [report('r1', THEIRS.id, OWNER.user, 'wrong', {note: 'The ratio is wrong'})]})
      await openTipAs(page, staff, THEIRS)

      const row = rowWith(waitingCard(page), 'Wrong or misleading')
      await expect(row).toContainText('The ratio is wrong')
      await row.getByRole('button', {name: 'Dismiss'}).click()
      await row.getByRole('button', {name: 'Dismiss report'}).click()

      await expect(waitingCard(page)).toHaveCount(0)
      expect((await mockRows(page, 'Report'))[0]).toMatchObject({status: 'dismissed'})
    })
  }
})

test.describe('the moderators\' queue', () => {
  const queue = () => ({
    Report: [
      report('r1', THEIRS.id, OWNER.user, 'dangerous', {note: 'Fumes'}),
      report('r2', MINE.id, OWNER.user2, 'spam'),
    ],
  })

  test('a moderator sees the tip reports in the generic queue, with the tip and the reason', async ({page}) => {
    await seedFeedback(page, queue())
    await signInAsPersona(page, 'moderator')
    await gotoInApp(page, ADMIN_PAGE)

    await expect(page.getByRole('heading', {level: 1, name: 'Feedback review'})).toBeVisible()
    await expect(queueRows(page)).toHaveCount(2)
    const dangerous = queueRows(page).filter({hasText: THEIRS.title})
    await expect(dangerous).toContainText('Dangerous advice')
    await expect(dangerous).toContainText('Fumes')
    await expect(dangerous.getByRole('button', {name: 'Confirm'})).toBeVisible()
    await expect(dangerous.getByRole('button', {name: 'Dismiss'})).toBeVisible()
  })

  test('a plain member does not get the queue', async ({page}) => {
    await seedFeedback(page, queue())
    await signInAsPersona(page, 'user')
    await page.goto(ADMIN_PAGE)

    await expect(queueRows(page)).toHaveCount(0)
    await expect(page.getByRole('button', {name: 'Confirm'})).toHaveCount(0)
  })

  test('a moderator dismisses a report with a note: the tip stays up and the reporter reads the note', async ({page}) => {
    await seedFeedback(page, queue())
    await signInAsPersona(page, 'moderator')
    await gotoInApp(page, ADMIN_PAGE)

    const row = queueRows(page).filter({hasText: THEIRS.title})
    await row.getByRole('button', {name: 'Dismiss'}).click()
    await row.getByRole('textbox', {name: 'Note (optional)'}).fill('Checked: ventilation is mentioned')
    await row.getByRole('button', {name: 'Dismiss report'}).click()

    await expect(queueRows(page)).toHaveCount(1)
    expect((await liveTip(page, THEIRS.id)).published).toBe(true)

    await switchPersonaInApp(page, 'user', `/tips/${THEIRS.id}`)
    await expect(rowWith(myCard(page), 'Dangerous advice')).toContainText('Dismissed: Checked: ventilation is mentioned')
    expect(await notificationsOf(page, OWNER.user, 'reportDecided')).toHaveLength(1)
  })

  test('a moderator confirms with nothing in the system: the tip stays up, the reporter is told it was confirmed', async ({page}) => {
    await seedFeedback(page, queue())
    await signInAsPersona(page, 'moderator')
    await gotoInApp(page, ADMIN_PAGE)

    const row = queueRows(page).filter({hasText: THEIRS.title})
    await row.getByRole('button', {name: 'Confirm'}).click()
    await expect(row.getByRole('radio', {name: 'Nothing in the system'})).toBeChecked()
    await row.getByRole('textbox', {name: 'Note (optional)'}).fill('I called the author')
    await row.getByRole('button', {name: 'Confirm report'}).click()

    await expect(queueRows(page)).toHaveCount(1)
    const saved = await liveTip(page, THEIRS.id)
    expect(saved.published).toBe(true)
    expect(saved.unpublishedReason).toBeUndefined()
    expect((await mockRows(page, 'Report')).find((item) => item.id === 'r1')).toMatchObject({status: 'confirmed', decisionNote: 'I called the author'})
    // The author is told nothing at all: no report, no decision.
    expect(await notificationsOf(page, OWNER.user2, 'unpublished')).toHaveLength(0)

    await switchPersonaInApp(page, 'user', `/tips/${THEIRS.id}`)
    await expect(rowWith(myCard(page), 'Dangerous advice')).toContainText('Confirmed')
  })

  test('a moderator confirms with a reason: the tip goes offline for readers and the author is told why', async ({page}) => {
    await seedFeedback(page, queue())
    await signInAsPersona(page, 'moderator')
    await gotoInApp(page, ADMIN_PAGE)

    const row = queueRows(page).filter({hasText: THEIRS.title})
    await row.getByRole('button', {name: 'Confirm'}).click()
    await pick(row.getByRole('radiogroup', {name: 'Why does the tip go offline?'}), 'Dangerous advice')
    await row.getByRole('button', {name: 'Confirm report'}).click()

    await expect(queueRows(page)).toHaveCount(1)
    const saved = await liveTip(page, THEIRS.id)
    expect(saved).toMatchObject({published: false, unpublishedReason: 'dangerous'})
    expect(await mockRows(page, 'AuditLog')).toMatchObject([{entityType: 'Tip', entityId: THEIRS.id, field: 'published', reason: 'dangerous', targetUserId: OWNER.user2}])
    expect(await notificationsOf(page, OWNER.user2, 'unpublished')).toMatchObject([{module: 'Tip', params: JSON.stringify({reason: 'dangerous'}), targetKind: 'tip', targetId: THEIRS.id}])
    expect(await notificationsOf(page, OWNER.user, 'reportDecided')).toHaveLength(1)

    // Readers cannot open it any more, its author can and reads why.
    await switchPersonaInApp(page, 'user', `/tips/${THEIRS.id}`)
    await expect(page.getByRole('heading', {level: 1, name: 'Page not found'})).toBeVisible()
    await switchPersonaInApp(page, 'user2', `/tips/${THEIRS.id}`)
    await expect(heading(page, THEIRS.title)).toBeVisible()
    await expect(page.getByRole('status').filter({hasText: 'This tip is offline'})).toContainText('Dangerous advice')
  })

  test('a report on a tip that went offline stays in the queue as "already removed" and can still be confirmed', async ({page}) => {
    await seedFeedback(page, {Report: [report('r1', OFFLINE.id, OWNER.user, 'spam')]}, [tip(OFFLINE, OWNER.user2, {published: false})])
    await signInAsPersona(page, 'moderator')
    await gotoInApp(page, ADMIN_PAGE)

    const row = queueRows(page).filter({hasText: OFFLINE.title})
    await expect(row).toContainText('Already removed')
    // There is nothing left to act on, but confirmation still offers the optional decision note.
    await row.getByRole('button', {name: 'Confirm'}).click()
    await expect(row.getByRole('textbox', {name: 'Note (optional)'})).toBeVisible()
    await row.getByRole('button', {name: 'Confirm report'}).click()

    await expect(queueRows(page)).toHaveCount(0)
    expect((await mockRows(page, 'Report'))[0]).toMatchObject({status: 'confirmed'})
  })
})

test.describe('taking a tip offline directly', () => {
  const unpublishButton = (page: Page) => page.getByRole('button', {name: 'Unpublish tip'}).first()
  const reasonDialog = (page: Page) => page.getByRole('dialog', {name: 'Why does this tip go offline?'})
  const banner = (page: Page) => page.getByRole('status').filter({hasText: 'This tip is offline'})

  async function openEditor(page: Page, persona: Persona, place: {id: string; title: string}) {
    await signInAsPersona(page, persona)
    await gotoInApp(page, `/tips/${place.id}/edit`)
    await expect(page.getByRole('textbox', {name: 'What problem are you solving?'})).toHaveValue(place.title)
  }

  test('a moderator unpublishing somebody else\'s tip in the editor gives a reason and a note; the author reads both', async ({page}) => {
    await seedFeedback(page)
    await openEditor(page, 'moderator', THEIRS)

    await unpublishButton(page).click()
    const dialog = reasonDialog(page)
    await pick(dialog, 'Dangerous advice')
    await dialog.getByRole('textbox', {name: 'Note for the owner (optional)'}).fill('Fix the glue step')
    await dialog.getByRole('button', {name: 'Unpublish', exact: true}).click()

    await expect(dialog).toHaveCount(0)
    await expect.poll(async () => (await liveTip(page, THEIRS.id)).published).toBe(false)
    expect(await liveTip(page, THEIRS.id)).toMatchObject({unpublishedReason: 'dangerous', unpublishedNote: 'Fix the glue step'})
    expect(await notificationsOf(page, OWNER.user2, 'unpublished')).toHaveLength(1)

    await switchPersonaInApp(page, 'user2', `/tips/${THEIRS.id}`)
    await expect(banner(page)).toContainText('Reason: Dangerous advice')
    await expect(banner(page)).toContainText('Note from the moderator: Fix the glue step')
  })

  test('an owner unpublishing their own tip gives no reason and leaves no banner', async ({page}) => {
    await seedFeedback(page)
    await openEditor(page, 'user', MINE)

    await unpublishButton(page).click()
    await expect(reasonDialog(page)).toHaveCount(0)
    await page.getByRole('dialog', {name: /^Unpublish this tip\?/}).getByRole('button', {name: 'Unpublish', exact: true}).click()

    await expect.poll(async () => (await liveTip(page, MINE.id)).published).toBe(false)
    expect((await liveTip(page, MINE.id)).unpublishedReason).toBeUndefined()
    expect(await notificationsOf(page, OWNER.user, 'unpublished')).toHaveLength(0)
  })

  test('an admin unpublishing somebody else\'s tip from the All tips list gives a reason', async ({page}) => {
    await seedFeedback(page)
    await signInAsPersona(page, 'admin')
    await gotoInApp(page, '/admin/tips')
    const row = page.getByRole('row', {name: new RegExp(THEIRS.title)})

    await row.getByRole('button', {name: 'Unpublish'}).click()
    const dialog = reasonDialog(page)
    await pick(dialog, 'Spam or advertising')
    await dialog.getByRole('button', {name: 'Unpublish', exact: true}).click()

    await expect(row).toContainText('Draft')
    expect(await liveTip(page, THEIRS.id)).toMatchObject({published: false, unpublishedReason: 'spam'})
  })
})
