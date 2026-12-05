import {expect, test} from './fixtures/mock-mode'
import type {Locator, Page} from '@playwright/test'
import {commentBody, commentRecord, gotoInApp, OWNER, seedTips, switchPersonaInApp, tipRecord} from './helpers/contributeTips'
import {signInAsPersona, type Persona} from './helpers/personas'
import {mockRows} from './helpers/storeLocations'

/**
 * Reports on a comment, end to end (`brainstorms/2026-12-05-reporting-tips-and-comments.md`): the Report button in the
 * comment's action row, the report dialog, one open report per person, and the moderators' queue where a report is dismissed,
 * confirmed with no action, confirmed with a removal or confirmed with a replacement text.
 *
 * Who may do what: any signed-in member reports a comment they did not write (a guest is asked to sign in; the author and a
 * removed comment have no button); ONLY moderators and admins decide, so the author never learns a report was filed; the person
 * who reported hears the outcome, and the author only hears what a moderator DID (removed it, changed its text).
 * A comment its author deleted first keeps its report in the queue, marked removed, with the original text for staff.
 *
 * A full page load wipes the in-memory mock: every flow signs in once and then stays in the page (`gotoInApp` /
 * `switchPersonaInApp`). Toasts are not asserted: a queued notification toast can cover them.
 */

const STAMP = '2026-03-01T10:00:00.000Z'
const ADMIN_PAGE = '/admin/feedback'

type Rec = Record<string, unknown>

/** The tip every comment sits on (written by `maker2`). */
const TIP = {id: 'tip-theirs', title: 'Maker contour shading'} as const
/** Written by `maker2` (persona `user2`): the one that gets reported. */
const SPAMMY = {id: 'c-spam', text: 'Buy cheap foam at example dot com now'} as const
/** Written by `cosplayer` (persona `user`). */
const MINE = {id: 'c-mine', text: 'Heat gun beats a hair dryer for EVA'} as const
const GONE = {id: 'c-gone', original: 'An unkind remark about your sewing'} as const

const comment = (place: {id: string; text: string}, owner: string, extra: Rec = {}): Rec =>
  commentRecord({id: place.id, content: place.text, owner, tipId: TIP.id, ...extra})

const report = (id: string, commentId: string, owner: string, reason: string, extra: Rec = {}): Rec =>
  ({id, targetModule: 'Comment', targetId: commentId, reason, status: 'open', owner, createdAt: STAMP, updatedAt: STAMP, ...extra})

async function seedFeedback(page: Page, extra: Record<string, Rec[]> = {}, comments: Rec[] = [comment(SPAMMY, OWNER.user2), comment(MINE, OWNER.user)]) {
  await seedTips(page, {Report: [], Suggestion: [], Draft: [], Vote: [], Comment: comments, AuditLog: [], ...extra}, [tipRecord({id: TIP.id, title: TIP.title, owner: OWNER.user2})])
}

// --- what the person sees ------------------------------------------------------------------------------------------

const reportButton = (scope: Locator) => scope.getByRole('button', {name: /^Report comment by/})
const reportDialog = (page: Page) => page.getByRole('dialog', {name: 'Report this comment'})
const myCard = (page: Page) => page.getByRole('region', {name: 'Your reports and suggestions', exact: true})
const waitingCard = (page: Page) => page.getByRole('region', {name: 'Reports and suggestions', exact: true})
const queueRows = (page: Page) => page.locator('main').getByRole('listitem').filter({hasText: 'Comment report'})
const body = (page: Page, text: string) => commentBody(page, text).first()

/** Opens the tip and waits for its comments; a guest loads the page, everybody else signs in and stays in the app. */
async function openThreadAs(page: Page, persona: Persona) {
  if (persona === 'guest') await page.goto(`/tips/${TIP.id}`)
  else {
    await signInAsPersona(page, persona)
    await gotoInApp(page, `/tips/${TIP.id}`)
  }
  await expect(page.getByRole('heading', {level: 1, name: TIP.title})).toBeVisible()
  await expect(page.getByRole('heading', {name: /^Comments \(\d+\)$/})).toBeVisible()
}

/** Presses a radio by its words (the real input is covered by its label) and waits until it is checked. */
async function pick(scope: Locator, label: string) {
  await scope.getByText(label, {exact: true}).click()
  await expect(scope.getByRole('radio', {name: label})).toBeChecked()
}

async function sendReport(page: Page, text: string, reason: string, note?: string) {
  await reportButton(body(page, text)).click()
  const dialog = reportDialog(page)
  await expect(dialog.getByRole('button', {name: 'Send report'})).toBeDisabled()
  await pick(dialog, reason)
  if (note) await dialog.getByRole('textbox', {name: 'Note (optional)'}).fill(note)
  await dialog.getByRole('button', {name: 'Send report'}).click()
  return dialog
}

const liveComment = async (page: Page, id: string) => (await mockRows(page, 'Comment')).find((row) => row.id === id)!
const notificationsOf = async (page: Page, owner: string, type: string) =>
  (await mockRows(page, 'Notification')).filter((row) => row.owner === owner && row.type === type)

// =====================================================================================================================

test.describe('a guest and the report button', () => {
  test('a guest pressing Report is asked to sign in and nothing is sent @smoke', async ({page}) => {
    await seedFeedback(page)
    await openThreadAs(page, 'guest')

    await reportButton(body(page, SPAMMY.text)).click()

    const dialog = page.getByRole('dialog', {name: 'Sign in to continue'})
    await expect(dialog).toContainText('Only people with an account can report a comment.')
    await expect(reportDialog(page)).toHaveCount(0)
    expect(await mockRows(page, 'Report')).toHaveLength(0)

    await dialog.getByRole('link', {name: 'Sign In'}).click()
    await expect(page).toHaveURL(new RegExp(`/login\\?redirect=(%2F|/)tips(%2F|/)${TIP.id}`))
  })
})

test.describe('reporting a comment', () => {
  test('a member reports a comment with a note: it waits in their list and nothing changes for readers', async ({page}) => {
    await seedFeedback(page)
    await openThreadAs(page, 'user')

    await sendReport(page, SPAMMY.text, 'Spam or advertising', 'Third post of the same link')

    await expect(reportDialog(page)).toHaveCount(0)
    const [saved] = await mockRows(page, 'Report')
    expect(saved).toMatchObject({targetModule: 'Comment', targetId: SPAMMY.id, reason: 'spam', note: 'Third post of the same link', status: 'open', owner: OWNER.user})
    // A report hides nothing by itself.
    expect(await liveComment(page, SPAMMY.id)).toMatchObject({content: SPAMMY.text, owner: OWNER.user2})
    await expect(body(page, SPAMMY.text)).toBeVisible()
  })

  test('every reason of a comment is offered, and nothing about duplicates or suggested edits', async ({page}) => {
    await seedFeedback(page)
    await openThreadAs(page, 'user')

    await reportButton(body(page, SPAMMY.text)).click()

    const dialog = reportDialog(page)
    for (const label of ['Spam or advertising', 'Harassment or hate', 'Inappropriate or offensive', 'Shares personal information', 'Something else']) {
      await expect(dialog.getByRole('radio', {name: label})).toBeVisible()
    }
    await expect(dialog.getByRole('radio')).toHaveCount(5)
    await expect(page.getByText('Suggest a change', {exact: true})).toHaveCount(0)
  })

  test('the author of a comment has no Report button on it, other people\'s comments do', async ({page}) => {
    await seedFeedback(page)
    await openThreadAs(page, 'user')

    await expect(reportButton(body(page, MINE.text))).toHaveCount(0)
    await expect(reportButton(body(page, SPAMMY.text))).toHaveCount(1)
  })

  test('a comment that was deleted has no Report button', async ({page}) => {
    await seedFeedback(page, {}, [comment(SPAMMY, OWNER.user2), commentRecord({id: GONE.id, content: '', owner: '', tipId: TIP.id, deleted: true})])
    await openThreadAs(page, 'user')

    await expect(reportButton(page.locator('main'))).toHaveCount(1)
    await expect(page.getByText('[deleted]')).toBeVisible()
  })

  test('a second report of the same comment by the same person is refused with its own text', async ({page}) => {
    await seedFeedback(page)
    await openThreadAs(page, 'user')
    await sendReport(page, SPAMMY.text, 'Spam or advertising')
    await expect(reportDialog(page)).toHaveCount(0)

    await reportButton(body(page, SPAMMY.text)).click()
    const dialog = reportDialog(page)
    await pick(dialog, 'Something else')
    await dialog.getByRole('button', {name: 'Send report'}).click()

    await expect(dialog.getByRole('alert')).toContainText('You already reported this. Wait for a moderator to decide first.')
    expect(await mockRows(page, 'Report')).toHaveLength(1)
  })

  test('somebody else can report the same comment, and the author is not told about either report', async ({page}) => {
    await seedFeedback(page, {Report: [report('r1', SPAMMY.id, OWNER.user, 'spam')]})
    await openThreadAs(page, 'moderator')

    await sendReport(page, SPAMMY.text, 'Harassment or hate')

    expect(await mockRows(page, 'Report')).toHaveLength(2)
    expect(await notificationsOf(page, OWNER.user2, 'reportFiled')).toHaveLength(0)
    expect(await notificationsOf(page, OWNER.user2, 'reportReceived')).toHaveLength(0)
  })

  test('cancelling the dialog sends nothing', async ({page}) => {
    await seedFeedback(page)
    await openThreadAs(page, 'user')
    await reportButton(body(page, SPAMMY.text)).click()
    await pick(reportDialog(page), 'Spam or advertising')

    await reportDialog(page).getByRole('button', {name: 'Cancel'}).click()

    await expect(reportDialog(page)).toHaveCount(0)
    expect(await mockRows(page, 'Report')).toHaveLength(0)
  })

  test('nobody but staff sees the open reports on a comment', async ({page}) => {
    await seedFeedback(page, {Report: [report('r1', SPAMMY.id, OWNER.user, 'spam', {note: 'Looks like advertising'})]})
    await openThreadAs(page, 'user2')

    await expect(waitingCard(page)).toHaveCount(0)
    await expect(myCard(page)).toHaveCount(0)
    await expect(page.getByText('Looks like advertising')).toHaveCount(0)
  })
})

test.describe('the moderators\' queue for comments', () => {
  const queue = () => ({
    Report: [
      report('r1', SPAMMY.id, OWNER.user, 'spam', {note: 'Same link again'}),
      report('r2', MINE.id, OWNER.user2, 'inappropriate'),
    ],
  })

  test('a moderator sees the comment reports with the comment text and the reason', async ({page}) => {
    await seedFeedback(page, queue())
    await signInAsPersona(page, 'moderator')
    await gotoInApp(page, ADMIN_PAGE)

    await expect(page.getByRole('heading', {level: 1, name: 'Feedback review'})).toBeVisible()
    await expect(queueRows(page)).toHaveCount(2)
    const row = queueRows(page).filter({hasText: SPAMMY.text})
    await expect(row).toContainText('Spam or advertising')
    await expect(row).toContainText('Same link again')
    await expect(row.getByRole('button', {name: 'Confirm'})).toBeVisible()
    await expect(row.getByRole('button', {name: 'Dismiss'})).toBeVisible()
  })

  test('a plain member does not get the queue', async ({page}) => {
    await seedFeedback(page, queue())
    await signInAsPersona(page, 'user')
    await page.goto(ADMIN_PAGE)

    await expect(queueRows(page)).toHaveCount(0)
    await expect(page.getByRole('button', {name: 'Confirm'})).toHaveCount(0)
  })

  test('a moderator dismisses a report: the comment stays and the reporter hears the decision', async ({page}) => {
    await seedFeedback(page, queue())
    await signInAsPersona(page, 'moderator')
    await gotoInApp(page, ADMIN_PAGE)

    const row = queueRows(page).filter({hasText: SPAMMY.text})
    await row.getByRole('button', {name: 'Dismiss'}).click()
    await row.getByRole('textbox', {name: 'Note (optional)'}).fill('Checked: it is a shop review')
    await row.getByRole('button', {name: 'Dismiss report'}).click()

    await expect(queueRows(page)).toHaveCount(1)
    expect(await liveComment(page, SPAMMY.id)).toMatchObject({content: SPAMMY.text})
    expect((await mockRows(page, 'Report')).find((item) => item.id === 'r1')).toMatchObject({status: 'dismissed', decisionNote: 'Checked: it is a shop review'})
    expect(await notificationsOf(page, OWNER.user, 'reportDecided')).toHaveLength(1)
    // The author is told nothing at all.
    expect(await notificationsOf(page, OWNER.user2, 'removedByModerator')).toHaveLength(0)
    expect(await notificationsOf(page, OWNER.user2, 'editedByModerator')).toHaveLength(0)
  })

  test('a moderator confirms with nothing in the system: the comment is untouched, the reporter is told it was confirmed', async ({page}) => {
    await seedFeedback(page, queue())
    await signInAsPersona(page, 'moderator')
    await gotoInApp(page, ADMIN_PAGE)

    const row = queueRows(page).filter({hasText: SPAMMY.text})
    await row.getByRole('button', {name: 'Confirm'}).click()
    await expect(row.getByRole('radio', {name: 'Nothing in the system'})).toBeChecked()
    await row.getByRole('textbox', {name: 'Note (optional)'}).fill('I called the author')
    await row.getByRole('button', {name: 'Confirm report'}).click()

    await expect(queueRows(page)).toHaveCount(1)
    expect(await liveComment(page, SPAMMY.id)).toMatchObject({content: SPAMMY.text, owner: OWNER.user2})
    expect((await mockRows(page, 'Report')).find((item) => item.id === 'r1')).toMatchObject({status: 'confirmed', decisionNote: 'I called the author'})
    expect(await mockRows(page, 'AuditLog')).toHaveLength(0)
    expect(await notificationsOf(page, OWNER.user, 'reportDecided')).toHaveLength(1)
    expect(await notificationsOf(page, OWNER.user2, 'removedByModerator')).toHaveLength(0)
  })

  test('a moderator confirms with a removal: readers see [deleted], the original is audited, the author is told what was done', async ({page}) => {
    await seedFeedback(page, queue())
    await signInAsPersona(page, 'moderator')
    await gotoInApp(page, ADMIN_PAGE)

    const row = queueRows(page).filter({hasText: SPAMMY.text})
    await row.getByRole('button', {name: 'Confirm'}).click()
    await pick(row.getByRole('radiogroup', {name: 'What happens to the comment?'}), 'Remove the comment')
    await row.getByRole('button', {name: 'Confirm report'}).click()

    await expect(queueRows(page)).toHaveCount(1)
    expect(await liveComment(page, SPAMMY.id)).toMatchObject({content: '', deleted: true})
    expect((await liveComment(page, SPAMMY.id)).owner).toBeUndefined()
    expect(await mockRows(page, 'AuditLog')).toMatchObject([{
      entityType: 'Comment', entityId: SPAMMY.id, action: 'soft_delete', oldValue: SPAMMY.text, targetUserId: OWNER.user2, reason: 'spam',
    }])
    expect(await notificationsOf(page, OWNER.user2, 'removedByModerator')).toMatchObject([{module: 'Comment', targetKind: 'tips', targetId: TIP.id, params: JSON.stringify({commentId: SPAMMY.id})}])
    expect(await notificationsOf(page, OWNER.user, 'reportDecided')).toHaveLength(1)

    // Readers see a deleted comment, and no Report button on it.
    await switchPersonaInApp(page, 'user', `/tips/${TIP.id}`)
    await expect(page.getByText(SPAMMY.text)).toHaveCount(0)
    await expect(page.getByText('[deleted]')).toBeVisible()
    await expect(reportButton(page.locator('main'))).toHaveCount(0)
  })

  test('a moderator confirms with a replacement text: the text changes, says so, and the author is told', async ({page}) => {
    await seedFeedback(page, queue())
    await signInAsPersona(page, 'moderator')
    await gotoInApp(page, ADMIN_PAGE)

    const row = queueRows(page).filter({hasText: SPAMMY.text})
    await row.getByRole('button', {name: 'Confirm'}).click()
    await pick(row.getByRole('radiogroup', {name: 'What happens to the comment?'}), 'Replace the text')
    // The replacement starts as what the comment says now, and cannot be sent empty.
    const textbox = row.getByRole('textbox', {name: 'New text'})
    await expect(textbox).toHaveValue(SPAMMY.text)
    await textbox.fill('')
    await expect(row.getByRole('button', {name: 'Confirm report'})).toBeDisabled()
    await textbox.fill('Foam shops are worth a look')
    await row.getByRole('button', {name: 'Confirm report'}).click()

    await expect(queueRows(page)).toHaveCount(1)
    const saved = await liveComment(page, SPAMMY.id)
    expect(saved).toMatchObject({content: 'Foam shops are worth a look', owner: OWNER.user2})
    expect(saved.editedByModeratorAt).toBeTruthy()
    expect(await mockRows(page, 'AuditLog')).toMatchObject([{action: 'moderator_edit', oldValue: SPAMMY.text, newValue: 'Foam shops are worth a look', targetUserId: OWNER.user2}])
    expect(await notificationsOf(page, OWNER.user2, 'editedByModerator')).toHaveLength(1)

    // Readers read the new text with the moderator label, never the original.
    await switchPersonaInApp(page, 'user', `/tips/${TIP.id}`)
    await expect(body(page, 'Foam shops are worth a look')).toContainText('edited by a moderator')
    await expect(page.getByText(SPAMMY.text)).toHaveCount(0)
  })

  test('a comment its author deleted first: the report stays, marked removed, with the original for staff, and can be closed', async ({page}) => {
    await seedFeedback(page, {
      Report: [report('r1', GONE.id, OWNER.user, 'harassment')],
      AuditLog: [{
        id: 'audit-gone', actorId: OWNER.user2, actorName: 'maker2', entityType: 'Comment', entityId: GONE.id, action: 'soft_delete',
        targetUserId: OWNER.user2, entityPath: `/tips/${TIP.id}#comment-${GONE.id}`, oldValue: GONE.original, createdAt: STAMP, updatedAt: STAMP,
      }],
    }, [commentRecord({id: GONE.id, content: '', owner: '', tipId: TIP.id, deleted: true})])
    await signInAsPersona(page, 'moderator')
    await gotoInApp(page, ADMIN_PAGE)

    const row = queueRows(page).filter({hasText: 'Removed comment'})
    await expect(row).toContainText('Already removed')
    await expect(row).toContainText(GONE.original)
    await expect(row).toContainText('Harassment or hate')
    // Nothing is left to act on, but confirmation still offers the optional decision note.
    await row.getByRole('button', {name: 'Confirm'}).click()
    await expect(row.getByRole('textbox', {name: 'Note (optional)'})).toBeVisible()
    await row.getByRole('button', {name: 'Confirm report'}).click()

    await expect(queueRows(page)).toHaveCount(0)
    expect((await mockRows(page, 'Report'))[0]).toMatchObject({status: 'confirmed'})
    expect(await notificationsOf(page, OWNER.user, 'reportDecided')).toHaveLength(1)
  })
})
