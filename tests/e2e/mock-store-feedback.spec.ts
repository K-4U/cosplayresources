import {expect, test} from './fixtures/mock-mode'
import type {Locator, Page} from '@playwright/test'
import {OWNER, storeCard, toggleFilter} from './helpers/contributeStores'
import {gotoInApp, seed, switchPersonaInApp} from './helpers/contributeTips'
import {signInAsPersona, type Persona} from './helpers/personas'
import {flag as shopFlag, mockRows, shop as shopRow, suggestion as shopSuggestion} from './helpers/storeLocations'

/**
 * Reports and suggested edits on a store, end to end (`brainstorms/2026-12-04-store-reports-and-suggestions-spec.md`):
 * the report and suggest dialogs, the owner's "N waiting" card, the person's own submissions, the closed / website down /
 * offline banners, the stores list and search with closed stores, and the moderators' queue.
 *
 * Who may do what: any signed-in member reports and suggests (a guest is asked to sign in); the store's owner and every
 * moderator / admin decide what is waiting on a store, reopen it, and read why it went offline; moderators and admins also
 * work the queue at /admin/stores/review; a moderator taking somebody else's store offline gives a reason, an owner none.
 *
 * A full page load wipes the in-memory mock: every flow signs in once and then stays in the page (`gotoInApp` /
 * `switchPersonaInApp`). The success toast is not asserted anywhere: a queued notification toast can cover it, so the
 * page state (card, banner, mock rows) is what proves the outcome.
 */

const STAMP = '2026-03-01T10:00:00.000Z'
const ADMIN_PAGE = '/admin/stores/review'

type Rec = Record<string, unknown>
type Place = {id: string; name: string}

/** Owned by admin: nobody who signs in as a plain member owns it. */
const SHOP = {id: 'store-shop', name: 'Verfhuis Noord'} as const
/** Owned by `cosplayer` (persona `user`). */
const MINE = {id: 'store-mine', name: 'Cosplayer Fabrics'} as const
/** Owned by admin; exists to be picked as "the store this is a duplicate of". */
const OTHER = {id: 'store-other', name: 'Dubbel Stoffen'} as const
/** Owned by `maker2` (persona `user2`): a store neither admin nor `cosplayer` owns, for moderators acting as staff. */
const THIRD = {id: 'store-third', name: 'Knoop en Garen'} as const

const DESCRIPTION = {[SHOP.id]: 'Paint and primer for props.', [MINE.id]: 'Satin and cotton for costumes.', [OTHER.id]: 'Fabric for everything.', [THIRD.id]: 'Buttons and thread.'}
const OWNERS = {[SHOP.id]: OWNER.admin, [MINE.id]: OWNER.user, [OTHER.id]: OWNER.admin, [THIRD.id]: OWNER.user2}

const store = (place: Place, extra: Rec = {}): Rec => ({
  id: place.id, name: place.name, url: `https://${place.id}.example.org`, description: DESCRIPTION[place.id as keyof typeof DESCRIPTION],
  tagIds: ['st-fabric'], paymentMethods: ['ideal'], owner: OWNERS[place.id as keyof typeof OWNERS], published: true, createdAt: STAMP, updatedAt: STAMP, ...extra,
})

const report = (id: string, storeId: string, owner: string, reason: string, extra: Rec = {}): Rec =>
  ({id, storeId, reason, status: 'open', owner, createdAt: STAMP, updatedAt: STAMP, ...extra})

const edit = (id: string, storeId: string, owner: string, field: string, base: unknown, proposed: unknown, extra: Rec = {}): Rec => ({
  id, storeId, field, baseValue: JSON.stringify(base), proposedValue: JSON.stringify(proposed), status: 'open', owner, createdAt: STAMP, updatedAt: STAMP, ...extra,
})

/** The models this spec owns, replaced whole before the first page load. */
async function seedFeedback(page: Page, extra: Record<string, Rec[]> = {}) {
  await seed(page, {
    Store: [store(SHOP), store(MINE), store(OTHER), store(THIRD)],
    StoreReport: [], StoreSuggestion: [], Draft: [], Vote: [], Location: [], LocationSuggestion: [], LocationFlag: [],
    ...extra,
  })
}

// --- what the person sees ------------------------------------------------------------------------------------------

const heading = (page: Page, name: string) => page.getByRole('heading', {level: 1, name})
/** The facts card in the sidebar: the quiet "Report this store" and "Suggest a change" buttons live here. */
const sidebar = (page: Page) => page.getByRole('complementary')
const reportButton = (page: Page) => sidebar(page).getByRole('button', {name: 'Report this store'})
const suggestButton = (page: Page) => sidebar(page).getByRole('button', {name: 'Suggest a change'})
/** The owner's and moderators' card, and the person's own list. Exact: one name is inside the other. */
const waitingCard = (page: Page) => page.getByRole('region', {name: 'Reports and suggestions', exact: true})
const myCard = (page: Page) => page.getByRole('region', {name: 'Your reports and suggestions', exact: true})
const banner = (page: Page, title: string) => page.getByRole('status').filter({hasText: title})
const votes = (page: Page) => page.getByRole('button', {name: /^(Recommended|Not recommended) \(/})
/** A row of a card or the queue by what it says. */
const rowWith = (scope: Locator, text: string | RegExp) => scope.getByRole('listitem').filter({hasText: text})
const queueRows = (page: Page, kind: 'Suggested shop' | 'Store report' | 'Suggested edit') => page.locator('main').getByRole('listitem').filter({hasText: kind})

/** Signs in without a reload (a guest loads the page) and opens a store page, waiting for its title. */
async function openStoreAs(page: Page, persona: Persona, place: Place) {
  if (persona === 'guest') await page.goto(`/stores/${place.id}`)
  else {
    await signInAsPersona(page, persona)
    await gotoInApp(page, `/stores/${place.id}`)
  }
  await expect(page.getByRole('heading', {level: 1})).toHaveCount(1)
  await expect(heading(page, place.name)).toBeVisible()
}

/** Opens the page of a store this persona may not see: the not-found page, never the store. */
async function expectNotFound(page: Page, persona: Persona, place: Place) {
  if (persona === 'guest') await page.goto(`/stores/${place.id}`)
  else {
    await signInAsPersona(page, persona)
    await gotoInApp(page, `/stores/${place.id}`)
  }
  await expect(page.getByRole('heading', {level: 1, name: 'Page not found'})).toBeVisible()
  await expect(heading(page, place.name)).toHaveCount(0)
}

const reportDialog = (page: Page) => page.getByRole('dialog', {name: 'Report this store'})
const suggestDialog = (page: Page) => page.getByRole('dialog', {name: 'Suggest a change'})

/** Presses a radio by its words (the real input is covered by its label) and waits until it is checked. */
async function pick(scope: Locator, label: string) {
  await scope.getByText(label, {exact: true}).click()
  await expect(scope.getByRole('radio', {name: label})).toBeChecked()
}

async function sendReport(page: Page, reason: string, note?: string) {
  await reportButton(page).click()
  const dialog = reportDialog(page)
  await expect(dialog.getByRole('button', {name: 'Send report'})).toBeDisabled()
  await pick(dialog, reason)
  if (note) await dialog.getByRole('textbox', {name: 'Note (optional)'}).fill(note)
  await dialog.getByRole('button', {name: 'Send report'}).click()
  return dialog
}

/** Opens "Suggest a change", picks a field and sets a text value; returns the dialog (Send not pressed). */
async function startSuggestion(page: Page, field: string, value: string) {
  await suggestButton(page).click()
  const dialog = suggestDialog(page)
  await dialog.getByRole('button', {name: field, exact: true}).click()
  await dialog.getByRole('textbox', {name: field, exact: true}).fill(value)
  return dialog
}

async function sendSuggestion(page: Page, field: string, value: string) {
  const dialog = await startSuggestion(page, field, value)
  await dialog.getByRole('button', {name: 'Send suggestion'}).click()
  await expect(dialog).toHaveCount(0)
}

const liveStore = async (page: Page, id: string) => (await mockRows(page, 'Store')).find((row) => row.id === id)!

// =====================================================================================================================

test.describe('a guest and the report / suggest buttons', () => {
  const ACTIONS = [
    {button: reportButton, name: 'Report this store'},
    {button: suggestButton, name: 'Suggest a change'},
  ]
  for (const {button, name} of ACTIONS) {
    test(`a guest pressing "${name}" is asked to sign in and nothing is sent${name.startsWith('Report') ? ' @smoke' : ''}`, async ({page}) => {
      await seedFeedback(page)
      await openStoreAs(page, 'guest', SHOP)

      await button(page).click()

      const dialog = page.getByRole('dialog', {name: 'Sign in to continue'})
      await expect(dialog).toContainText('Only people with an account can report a store or suggest a change.')
      await expect(reportDialog(page)).toHaveCount(0)
      await expect(suggestDialog(page)).toHaveCount(0)
      expect(await mockRows(page, 'StoreReport')).toHaveLength(0)
      expect(await mockRows(page, 'StoreSuggestion')).toHaveLength(0)

      await dialog.getByRole('link', {name: 'Sign In'}).click()
      await expect(page).toHaveURL(new RegExp(`/login\\?redirect=(%2F|/)stores(%2F|/)${SHOP.id}`))
    })
  }

  test('the same two actions in the "More options" menu also ask a guest to sign in', async ({page}) => {
    await seedFeedback(page)
    await openStoreAs(page, 'guest', SHOP)

    for (const name of ['Report this store', 'Suggest a change']) {
      await page.getByRole('button', {name: 'More options'}).click()
      await page.getByText(name, {exact: true}).last().click()
      const dialog = page.getByRole('dialog', {name: 'Sign in to continue'})
      await expect(dialog).toBeVisible()
      await dialog.getByRole('button', {name: 'Cancel'}).click()
      await expect(dialog).toHaveCount(0)
    }
    expect(await mockRows(page, 'StoreReport')).toHaveLength(0)
  })

  test('a guest sees neither the waiting card nor the list of own submissions', async ({page}) => {
    await seedFeedback(page, {StoreReport: [report('r1', MINE.id, OWNER.user2, 'other', {note: 'Opening hours are wrong'})]})
    await openStoreAs(page, 'guest', MINE)

    await expect(reportButton(page)).toBeVisible()
    await expect(waitingCard(page)).toHaveCount(0)
    await expect(myCard(page)).toHaveCount(0)
    await expect(page.getByText('Opening hours are wrong')).toHaveCount(0)
  })
})

test.describe('reporting a store', () => {
  test('a member reports a closed store with a note: it waits in their own list', async ({page}) => {
    await seedFeedback(page)
    await openStoreAs(page, 'user2', SHOP)
    await expect(myCard(page)).toHaveCount(0)

    await sendReport(page, 'This store has closed for good', 'The shop window is papered over')

    await expect(reportDialog(page)).toHaveCount(0)
    const row = rowWith(myCard(page), 'This store has closed for good')
    await expect(row).toContainText('Waiting for an answer')
    const [saved] = await mockRows(page, 'StoreReport')
    expect(saved).toMatchObject({storeId: SHOP.id, reason: 'closed', note: 'The shop window is papered over', status: 'open', owner: OWNER.user2})
    // A report does not close anything by itself.
    await expect(banner(page, 'This store has closed')).toHaveCount(0)
    expect((await liveStore(page, SHOP.id)).closedAt).toBeUndefined()
  })

  test('the person can withdraw a waiting report', async ({page}) => {
    await seedFeedback(page)
    await openStoreAs(page, 'user2', SHOP)
    await sendReport(page, 'Something else', 'Wrong opening hours')
    await expect(myCard(page)).toContainText('Waiting for an answer')

    await myCard(page).getByRole('button', {name: 'Withdraw'}).click()

    await expect(myCard(page)).toHaveCount(0)
    expect(await mockRows(page, 'StoreReport')).toHaveLength(0)
  })

  test('a duplicate needs the other store to be picked, and it is saved with it', async ({page}) => {
    await seedFeedback(page)
    await openStoreAs(page, 'user2', SHOP)
    await reportButton(page).click()
    const dialog = reportDialog(page)

    await pick(dialog, 'This store is a duplicate of another store')
    const send = dialog.getByRole('button', {name: 'Send report'})
    await expect(send).toBeDisabled()
    const picker = dialog.getByRole('combobox', {name: /Which store is it a duplicate of\?/})
    await picker.click()
    // The store being reported is not offered as its own duplicate.
    await expect(page.getByRole('option', {name: SHOP.name})).toHaveCount(0)
    await page.getByRole('option', {name: OTHER.name}).click()
    await expect(send).toBeEnabled()
    await send.click()

    await expect(dialog).toHaveCount(0)
    await expect(rowWith(myCard(page), 'This store is a duplicate of another store')).toContainText('Waiting for an answer')
    expect(await mockRows(page, 'StoreReport')).toMatchObject([{reason: 'duplicate', duplicateOfStoreId: OTHER.id, storeId: SHOP.id}])
  })

  test('cancelling the dialog sends nothing', async ({page}) => {
    await seedFeedback(page)
    await openStoreAs(page, 'user', SHOP)
    await reportButton(page).click()
    await pick(reportDialog(page), 'This is a scam or harmful')

    await reportDialog(page).getByRole('button', {name: 'Cancel'}).click()

    await expect(reportDialog(page)).toHaveCount(0)
    await expect(myCard(page)).toHaveCount(0)
    expect(await mockRows(page, 'StoreReport')).toHaveLength(0)
  })

  // What is already known about a store is not offered as a reason.
  const KNOWN: {why: string; extra: Rec; place: Place; hidden: string}[] = [
    {why: 'a closed store cannot be reported closed', extra: {closedAt: STAMP}, place: SHOP, hidden: 'This store has closed for good'},
    {why: 'a store with a website marked down cannot be reported down', extra: {websiteDownAt: STAMP}, place: SHOP, hidden: 'The website no longer works'},
    {why: 'a store without a website has no website to report', extra: {url: null}, place: SHOP, hidden: 'The website no longer works'},
  ]
  for (const {why, extra, place, hidden} of KNOWN) {
    test(`${why}`, async ({page}) => {
      await seedFeedback(page, {Store: [store(SHOP, extra), store(MINE), store(OTHER)]})
      await openStoreAs(page, 'user2', place)
      await reportButton(page).click()

      const dialog = reportDialog(page)
      await expect(dialog.getByRole('radio', {name: 'This is a scam or harmful'})).toBeVisible()
      await expect(dialog.getByRole('radio', {name: hidden})).toHaveCount(0)
    })
  }

  test('the owner of a store may also report it', async ({page}) => {
    await seedFeedback(page)
    await openStoreAs(page, 'user', MINE)

    await sendReport(page, 'Something else', 'My own note')

    await expect(rowWith(myCard(page), 'Something else')).toContainText('Waiting for an answer')
  })
})

test.describe('the answer to a person\'s own report or suggestion', () => {
  test('a decided one shows the answer in words, with the reason, and can be cleared', async ({page}) => {
    await seedFeedback(page, {
      StoreReport: [report('r-dismissed', MINE.id, OWNER.user2, 'closed', {status: 'dismissed', decisionNote: 'It is open: I was there yesterday', decidedBy: OWNER.user, decidedAt: STAMP})],
      StoreSuggestion: [edit('s-declined', MINE.id, OWNER.user2, 'name', MINE.name, 'Cosplayer Fabrics BV', {status: 'declined', declineReason: 'not_needed', decidedBy: OWNER.user, decidedAt: STAMP})],
    })
    await openStoreAs(page, 'user2', MINE)

    const dismissed = rowWith(myCard(page), 'This store has closed for good')
    await expect(dismissed).toContainText('Dismissed: It is open: I was there yesterday')
    const declined = rowWith(myCard(page), 'Suggested change: Name')
    await expect(declined).toContainText('Declined: The store is fine as it is')

    await dismissed.getByRole('button', {name: 'Clear'}).click()
    await expect(dismissed).toHaveCount(0)
    await expect(declined).toBeVisible()
    expect(await mockRows(page, 'StoreReport')).toHaveLength(0)
    expect(await mockRows(page, 'StoreSuggestion')).toHaveLength(1)
  })

  test('what somebody else sent is nobody else\'s list', async ({page}) => {
    await seedFeedback(page, {StoreReport: [report('r1', MINE.id, OWNER.user2, 'other', {status: 'dismissed', decisionNote: 'Checked, fine'})]})
    await openStoreAs(page, 'user', MINE)

    await expect(myCard(page)).toHaveCount(0)
    await expect(page.getByText('Checked, fine')).toHaveCount(0)
  })
})

test.describe('suggesting a change', () => {
  test('Send stays disabled until the value differs from what the store says now', async ({page}) => {
    await seedFeedback(page)
    await openStoreAs(page, 'user2', MINE)
    await suggestButton(page).click()
    const dialog = suggestDialog(page)

    await dialog.getByRole('button', {name: 'Name', exact: true}).click()
    const name = dialog.getByRole('textbox', {name: 'Name', exact: true})
    const send = dialog.getByRole('button', {name: 'Send suggestion'})
    await expect(name).toHaveValue(MINE.name)
    await expect(send).toBeDisabled()

    await name.fill('Cosplayer Fabrics Utrecht')
    await expect(send).toBeEnabled()
    await name.fill(MINE.name)
    await expect(send).toBeDisabled()
    await name.fill('')
    await expect(send).toBeDisabled()
    expect(await mockRows(page, 'StoreSuggestion')).toHaveLength(0)
  })

  test('a suggestion waits in the member\'s list with what changes, and nothing goes live', async ({page}) => {
    await seedFeedback(page)
    await openStoreAs(page, 'user2', MINE)

    await sendSuggestion(page, 'Name', 'Cosplayer Fabrics Utrecht')

    const row = rowWith(myCard(page), 'Suggested change: Name')
    await expect(row).toContainText('Waiting for an answer')
    await expect(row).toContainText('Now')
    await expect(row).toContainText(MINE.name)
    await expect(row).toContainText('Suggested')
    await expect(row).toContainText('Cosplayer Fabrics Utrecht')
    await expect(heading(page, MINE.name)).toBeVisible()
    expect(await mockRows(page, 'StoreSuggestion')).toMatchObject([{field: 'name', status: 'open', owner: OWNER.user2}])
  })

  test('a second suggestion for the same field replaces the first one', async ({page}) => {
    await seedFeedback(page)
    await openStoreAs(page, 'user2', MINE)
    await sendSuggestion(page, 'Name', 'Cosplayer Fabrics Utrecht')

    await sendSuggestion(page, 'Name', 'Cosplayer Fabrics Zwolle')

    await expect(rowWith(myCard(page), 'Suggested change: Name')).toHaveCount(1)
    await expect(myCard(page)).toContainText('Cosplayer Fabrics Zwolle')
    await expect(myCard(page)).not.toContainText('Cosplayer Fabrics Utrecht')
    expect(await mockRows(page, 'StoreSuggestion')).toHaveLength(1)
  })

  test('the owner sees what is waiting and accepts: the live name changes and the author reads "Accepted"', async ({page}) => {
    await seedFeedback(page)
    await openStoreAs(page, 'user2', MINE)
    await sendSuggestion(page, 'Name', 'Cosplayer Fabrics Utrecht')

    await switchPersonaInApp(page, 'user', `/stores/${MINE.id}`)
    await expect(heading(page, MINE.name)).toBeVisible()
    await expect(waitingCard(page)).toContainText('1 waiting')
    const row = rowWith(waitingCard(page), 'Suggested change: Name')
    await expect(row).toContainText('Cosplayer Fabrics Utrecht')
    // The owner is told what, not who.
    await expect(row).not.toContainText('maker2')
    await row.getByRole('button', {name: 'Accept'}).click()

    await expect(heading(page, 'Cosplayer Fabrics Utrecht')).toBeVisible()
    await expect(waitingCard(page)).toHaveCount(0)
    expect((await liveStore(page, MINE.id)).name).toBe('Cosplayer Fabrics Utrecht')

    await switchPersonaInApp(page, 'user2', `/stores/${MINE.id}`)
    await expect(heading(page, 'Cosplayer Fabrics Utrecht')).toBeVisible()
    await expect(rowWith(myCard(page), 'Suggested change: Name')).toContainText('Accepted')
  })

  test('the owner declines with a reason and the author reads it', async ({page}) => {
    await seedFeedback(page, {StoreSuggestion: [edit('s1', MINE.id, OWNER.user2, 'name', MINE.name, 'Fabrics Cosplayer')]})
    await openStoreAs(page, 'user', MINE)

    const row = rowWith(waitingCard(page), 'Suggested change: Name')
    await row.getByRole('button', {name: 'Decline'}).click()
    await pick(row, 'The store is fine as it is')
    await row.getByRole('button', {name: 'Decline suggestion'}).click()

    await expect(waitingCard(page)).toHaveCount(0)
    await expect(heading(page, MINE.name)).toBeVisible()
    expect(await mockRows(page, 'StoreSuggestion')).toMatchObject([{status: 'declined', declineReason: 'not_needed'}])

    await switchPersonaInApp(page, 'user2', `/stores/${MINE.id}`)
    await expect(rowWith(myCard(page), 'Suggested change: Name')).toContainText('Declined: The store is fine as it is')
  })

  test('a description suggestion shows a word diff that never relies on colour: added and removed are spoken', async ({page}) => {
    await seedFeedback(page)
    await openStoreAs(page, 'user2', MINE)
    await suggestButton(page).click()
    const dialog = suggestDialog(page)
    await dialog.getByRole('button', {name: 'Description', exact: true}).click()
    const editor = dialog.getByRole('textbox', {name: 'Description'})
    await expect(editor).toHaveText(DESCRIPTION[MINE.id])
    await editor.fill('Satin and wool for costumes.')
    await dialog.getByRole('button', {name: 'Send suggestion'}).click()
    await expect(dialog).toHaveCount(0)

    const mine = rowWith(myCard(page), 'Suggested change: Description')
    await expect(mine.getByRole('deletion')).toHaveText('removed: cotton')
    await expect(mine.getByRole('insertion')).toHaveText('added: wool')

    await switchPersonaInApp(page, 'user', `/stores/${MINE.id}`)
    const owner = rowWith(waitingCard(page), 'Suggested change: Description')
    await expect(owner.getByRole('deletion')).toHaveText('removed: cotton')
    await expect(owner.getByRole('insertion')).toHaveText('added: wool')
    await owner.getByRole('button', {name: 'Accept'}).click()
    await expect(page.getByText('Satin and wool for costumes.')).toBeVisible()
  })

  test('a suggestion made against an old value is marked outdated for the owner', async ({page}) => {
    await seedFeedback(page, {StoreSuggestion: [edit('s1', MINE.id, OWNER.user2, 'name', 'Cosplay Fabrics', 'Cosplay Fabrics BV')]})
    await openStoreAs(page, 'user', MINE)

    await expect(rowWith(waitingCard(page), 'Suggested change: Name')).toContainText('Outdated')
  })

  test('the website banner suggests the new address: a member sends it, the owner accepts and the banner goes', async ({page}) => {
    await seedFeedback(page, {Store: [store(SHOP), store(MINE, {websiteDownAt: STAMP}), store(OTHER)]})
    await openStoreAs(page, 'user2', MINE)
    await expect(banner(page, 'The website may be down')).toBeVisible()

    await banner(page, 'The website may be down').getByRole('button', {name: 'Suggest the new address'}).click()
    // Opens on the address field at once: no field to pick first.
    const dialog = suggestDialog(page)
    const address = dialog.getByRole('textbox', {name: 'Website address'})
    await expect(address).toHaveValue(`https://${MINE.id}.example.org`)
    await expect(dialog.getByRole('button', {name: 'Send suggestion'})).toBeDisabled()
    await address.fill('new-address.example.org')
    await dialog.getByRole('button', {name: 'Send suggestion'}).click()
    await expect(dialog).toHaveCount(0)
    expect(await mockRows(page, 'StoreSuggestion')).toMatchObject([{field: 'url', proposedValue: JSON.stringify('https://new-address.example.org')}])

    await switchPersonaInApp(page, 'user', `/stores/${MINE.id}`)
    await rowWith(waitingCard(page), 'Suggested change: Website address').getByRole('button', {name: 'Accept'}).click()

    await expect(banner(page, 'The website may be down')).toHaveCount(0)
    await expect(page.getByRole('link', {name: /new-address\.example\.org/}).first()).toBeVisible()
  })

  test('a guest pressing "Suggest the new address" is asked to sign in', async ({page}) => {
    await seedFeedback(page, {Store: [store(SHOP), store(MINE, {websiteDownAt: STAMP}), store(OTHER)]})
    await openStoreAs(page, 'guest', MINE)

    await banner(page, 'The website may be down').getByRole('button', {name: 'Suggest the new address'}).click()

    await expect(page.getByRole('dialog', {name: 'Sign in to continue'})).toBeVisible()
    await expect(suggestDialog(page)).toHaveCount(0)
  })
})

test.describe('who decides what is waiting on a store', () => {
  const WAITING = () => ({
    StoreReport: [report('r1', MINE.id, OWNER.user2, 'other', {note: 'Opening hours are wrong'})],
    StoreSuggestion: [edit('s1', MINE.id, OWNER.user2, 'name', MINE.name, 'Cosplayer Fabrics Utrecht')],
  })
  // `author`: maker2 sent both. The owner of MINE is `cosplayer` (user).
  const PEOPLE: {persona: Persona; decides: boolean; sees: string}[] = [
    {persona: 'user', decides: true, sees: 'the owner'},
    {persona: 'moderator', decides: true, sees: 'a moderator'},
    {persona: 'admin', decides: true, sees: 'an admin'},
    {persona: 'user2', decides: false, sees: 'the author is not the owner'},
    {persona: 'guest', decides: false, sees: 'a guest'},
  ]
  for (const {persona, decides, sees} of PEOPLE) {
    test(`${persona} ${decides ? 'sees' : 'does not see'} the waiting card on someone else's... store (${sees})`, async ({page}) => {
      await seedFeedback(page, WAITING())
      await openStoreAs(page, persona, MINE)

      if (decides) {
        await expect(waitingCard(page)).toContainText('2 waiting')
        await expect(waitingCard(page).getByRole('button', {name: 'Accept'})).toBeVisible()
        await expect(waitingCard(page).getByRole('button', {name: 'Confirm'})).toBeVisible()
      } else {
        await expect(reportButton(page)).toBeVisible()
        await expect(waitingCard(page)).toHaveCount(0)
        await expect(page.getByRole('button', {name: 'Accept'})).toHaveCount(0)
        await expect(page.getByRole('button', {name: 'Confirm'})).toHaveCount(0)
      }
    })
  }

  test('a member who does not own the store does not see its waiting items either', async ({page}) => {
    await seedFeedback(page, {StoreReport: [report('r1', SHOP.id, OWNER.user2, 'other', {note: 'Opening hours are wrong'})]})
    await openStoreAs(page, 'user', SHOP)

    await expect(reportButton(page)).toBeVisible()
    await expect(waitingCard(page)).toHaveCount(0)
    await expect(page.getByText('Opening hours are wrong')).toHaveCount(0)
  })

  test('an owner confirming a scam report on their own store is told it goes offline, and is not asked for a reason', async ({page}) => {
    await seedFeedback(page, {StoreReport: [report('r1', MINE.id, OWNER.user2, 'scam', {note: 'Never delivered'})]})
    await openStoreAs(page, 'user', MINE)

    const row = rowWith(waitingCard(page), 'This is a scam or harmful')
    await row.getByRole('button', {name: 'Confirm'}).click()
    await expect(row.getByText('Confirming takes your store offline.')).toBeVisible()
    await expect(row.getByRole('radio')).toHaveCount(0)
    await row.getByRole('button', {name: 'Confirm and take offline'}).click()

    await expect(waitingCard(page)).toHaveCount(0)
    const saved = await liveStore(page, MINE.id)
    expect(saved.published).toBe(false)
    // Owners give no reason, so no moderator banner appears for a store the owner took offline.
    expect(saved.unpublishedReason).toBeUndefined()
    await expect(banner(page, 'This store is offline')).toHaveCount(0)
  })

  test('dismissing a report with a note: the author reads the note', async ({page}) => {
    await seedFeedback(page, {StoreReport: [report('r1', MINE.id, OWNER.user2, 'closed')]})
    await openStoreAs(page, 'user', MINE)

    const row = rowWith(waitingCard(page), 'This store has closed for good')
    await row.getByRole('button', {name: 'Dismiss'}).click()
    await row.getByRole('textbox', {name: 'Note (optional)'}).fill('We are open every day')
    await row.getByRole('button', {name: 'Dismiss report'}).click()

    await expect(waitingCard(page)).toHaveCount(0)
    await expect(banner(page, 'This store has closed')).toHaveCount(0)

    await switchPersonaInApp(page, 'user2', `/stores/${MINE.id}`)
    await expect(rowWith(myCard(page), 'This store has closed for good')).toContainText('Dismissed: We are open every day')
  })
})

test.describe('a closed store', () => {
  const CLOSED = {id: 'store-closed', name: 'Lijmhoek Zuid'} as const
  const closedStore = (extra: Rec = {}): Rec => ({
    id: CLOSED.id, name: CLOSED.name, url: 'https://lijmhoek.example.org', description: 'Glue for prop makers', tagIds: ['st-fabric'],
    paymentMethods: ['ideal'], owner: OWNER.user, published: true, closedAt: STAMP, createdAt: STAMP, updatedAt: STAMP, ...extra,
  })
  const seedClosed = (page: Page, extra: Record<string, Rec[]> = {}) =>
    seedFeedback(page, {Store: [store(SHOP), store(MINE), store(OTHER), closedStore()], ...extra})

  test('the owner confirms a "closed" report: banner, voting locked with the reason, then Reopen brings it all back', async ({page}) => {
    await seedFeedback(page, {StoreReport: [report('r1', MINE.id, OWNER.user2, 'closed')]})
    await openStoreAs(page, 'user', MINE)
    await expect(votes(page).first()).toBeEnabled()
    await expect(banner(page, 'This store has closed')).toHaveCount(0)

    await rowWith(waitingCard(page), 'This store has closed for good').getByRole('button', {name: 'Confirm'}).click()

    await expect(banner(page, 'This store has closed')).toContainText('The page and the comments stay readable, but voting is closed.')
    await expect(waitingCard(page)).toHaveCount(0)
    for (const button of await votes(page).all()) await expect(button).toBeDisabled()
    await expect(votes(page)).toHaveCount(2)
    await expect(page.getByText('Voting is closed because the store has closed.')).toBeVisible()
    expect((await liveStore(page, MINE.id)).closedAt).toBeTruthy()

    await banner(page, 'This store has closed').getByRole('button', {name: 'Reopen the store'}).click()

    await expect(banner(page, 'This store has closed')).toHaveCount(0)
    await expect(page.getByText('Voting is closed because the store has closed.')).toHaveCount(0)
    for (const button of await votes(page).all()) await expect(button).toBeEnabled()
    expect((await liveStore(page, MINE.id)).closedAt).toBeUndefined()
  })

  test('the stores list hides it, "Show closed stores" lists it with a Closed pill, and Reopen puts it back without one', async ({page}) => {
    await seedClosed(page)
    await signInAsPersona(page, 'user')
    await gotoInApp(page, '/stores')
    await expect(storeCard(page, new RegExp(MINE.name))).toBeVisible()
    await expect(storeCard(page, new RegExp(CLOSED.name))).toHaveCount(0)

    await toggleFilter(page, 'Closed stores', 'Show closed stores')
    await expect(page).toHaveURL(/\/stores\?closed=1/)
    await expect(storeCard(page, new RegExp(CLOSED.name))).toContainText('Closed')
    await expect(storeCard(page, new RegExp(MINE.name))).not.toContainText('Closed')

    // Opening it still works (a closed store stays readable) and the owner reopens it from the banner.
    await storeCard(page, new RegExp(CLOSED.name)).click()
    await expect(heading(page, CLOSED.name)).toBeVisible()
    await banner(page, 'This store has closed').getByRole('button', {name: 'Reopen the store'}).click()
    await expect(banner(page, 'This store has closed')).toHaveCount(0)

    await gotoInApp(page, '/stores')
    await expect(storeCard(page, new RegExp(CLOSED.name))).toBeVisible()
    await expect(storeCard(page, new RegExp(CLOSED.name))).not.toContainText('Closed')
  })

  test('a visitor can open the closed store by its link, but the list shows it only on request', async ({page}) => {
    await seedClosed(page)
    await page.goto('/stores?closed=1')
    await expect(storeCard(page, new RegExp(CLOSED.name))).toContainText('Closed')
    await expect(page.getByRole('region', {name: 'Closed stores'}).getByRole('checkbox', {name: 'Show closed stores'})).toBeChecked()
  })

  // Reopen is for the owner and the moderators; voting is closed for everybody, a guest included.
  const REOPEN: {persona: Persona; may: boolean}[] = [
    {persona: 'user', may: true},
    {persona: 'moderator', may: true},
    {persona: 'admin', may: true},
    {persona: 'user2', may: false},
    {persona: 'guest', may: false},
  ]
  for (const {persona, may} of REOPEN) {
    test(`${persona} ${may ? 'can' : 'cannot'} reopen a closed store; nobody can vote on it`, async ({page}) => {
      await seedClosed(page)
      await openStoreAs(page, persona, CLOSED)

      await expect(banner(page, 'This store has closed')).toBeVisible()
      await expect(banner(page, 'This store has closed').getByRole('button', {name: 'Reopen the store'})).toHaveCount(may ? 1 : 0)
      await expect(votes(page)).toHaveCount(2)
      for (const button of await votes(page).all()) await expect(button).toBeDisabled()
      await expect(page.getByText('Voting is closed because the store has closed.')).toBeVisible()
      // Closed: nothing left to report as closed.
      if (persona !== 'guest') {
        await reportButton(page).click()
        await expect(reportDialog(page).getByRole('radio', {name: 'This store has closed for good'})).toHaveCount(0)
      }
    })
  }

  test('a moderator reopening a store they do not own: it is open again for everybody', async ({page}) => {
    await seedClosed(page)
    await openStoreAs(page, 'moderator', CLOSED)

    await banner(page, 'This store has closed').getByRole('button', {name: 'Reopen the store'}).click()

    await expect(banner(page, 'This store has closed')).toHaveCount(0)
    expect((await liveStore(page, CLOSED.id)).closedAt).toBeUndefined()
    await switchPersonaInApp(page, 'user2', `/stores/${CLOSED.id}`)
    await expect(heading(page, CLOSED.name)).toBeVisible()
    await expect(banner(page, 'This store has closed')).toHaveCount(0)
    for (const button of await votes(page).all()) await expect(button).toBeEnabled()
  })

  test('site search leaves a closed store out until "Include closed stores" is on', async ({page}) => {
    await seedClosed(page)
    await signInAsPersona(page, 'user')
    await gotoInApp(page, '/search?q=lijmhoek')
    const results = page.getByRole('region', {name: 'Stores', exact: true})
    await expect(page.getByRole('heading', {level: 1})).toHaveCount(1)
    await expect(page.getByText('Nothing found for “lijmhoek”')).toBeVisible()
    await expect(results).toHaveCount(0)

    await page.getByRole('checkbox', {name: 'Include closed stores'}).click()

    await expect(page).toHaveURL(/closed=1/)
    await expect(results.getByRole('link', {name: new RegExp(CLOSED.name)})).toBeVisible()
    // The switch follows the URL, so it flips a moment after the press: press, then wait for the outcome.
    await page.getByRole('checkbox', {name: 'Include closed stores'}).click()
    await expect(page).not.toHaveURL(/closed=1/)
    await expect(page.getByRole('checkbox', {name: 'Include closed stores'})).not.toBeChecked()
    await expect(results).toHaveCount(0)
  })

  test('a website marked down shows the warning banner to everybody, not "closed"', async ({page}) => {
    await seedFeedback(page, {Store: [store(SHOP), store(MINE, {websiteDownAt: STAMP}), store(OTHER)]})
    await openStoreAs(page, 'user2', MINE)

    await expect(banner(page, 'The website may be down')).toContainText('Visitors told us the website no longer works.')
    await expect(banner(page, 'This store has closed')).toHaveCount(0)
    for (const button of await votes(page).all()) await expect(button).toBeEnabled()
  })

  test('the owner confirming a "website no longer works" report puts the warning on the page', async ({page}) => {
    await seedFeedback(page, {StoreReport: [report('r1', MINE.id, OWNER.user2, 'website_dead')]})
    await openStoreAs(page, 'user', MINE)
    await expect(banner(page, 'The website may be down')).toHaveCount(0)

    await rowWith(waitingCard(page), 'The website no longer works').getByRole('button', {name: 'Confirm'}).click()

    await expect(banner(page, 'The website may be down')).toBeVisible()
    await expect(waitingCard(page)).toHaveCount(0)
  })
})

test.describe('a store a moderator took offline', () => {
  const OFFLINE = {id: 'store-offline', name: 'Stoffenparadijs Online'} as const
  const offline = (): Rec => ({
    id: OFFLINE.id, name: OFFLINE.name, url: 'https://stoffen.example.org', description: 'Listed twice by accident', tagIds: ['st-fabric'],
    paymentMethods: ['ideal'], owner: OWNER.user, published: false, unpublishedReason: 'duplicate',
    unpublishedNote: 'Add the webshop address to the other store instead', unpublishedAt: STAMP, duplicateOfStoreId: OTHER.id, createdAt: STAMP, updatedAt: STAMP,
  })
  const seedOffline = (page: Page) => seedFeedback(page, {Store: [store(SHOP), store(MINE), store(OTHER), offline()]})

  // The reason is for the people who can fix it: the owner and the moderators. Everybody else gets "not found".
  const SEES: {persona: Persona; banner: boolean}[] = [
    {persona: 'user', banner: true},
    {persona: 'moderator', banner: true},
    {persona: 'admin', banner: true},
    {persona: 'user2', banner: false},
    {persona: 'guest', banner: false},
  ]
  for (const {persona, banner: shown} of SEES) {
    test(`${persona} ${shown ? 'reads why it is offline' : 'gets the not-found page'}`, async ({page}) => {
      await seedOffline(page)
      if (!shown) return expectNotFound(page, persona, OFFLINE)

      await openStoreAs(page, persona, OFFLINE)
      const notice = banner(page, 'This store is offline')
      await expect(notice).toContainText('A moderator took it offline. Visitors cannot see it.')
      await expect(notice).toContainText('Reason: Duplicate of another store')
      await expect(notice).toContainText('Note from the moderator: Add the webshop address to the other store instead')
      await expect(notice.getByRole('link', {name: 'View the other store'})).toHaveAttribute('href', `/stores/${OTHER.id}`)
      // A store nobody can see has nobody to report it to.
      await expect(reportButton(page)).toHaveCount(0)
    })
  }

  test('the owner sees the same banner in the editor', async ({page}) => {
    await seedOffline(page)
    await signInAsPersona(page, 'user')
    await gotoInApp(page, `/stores/${OFFLINE.id}/edit`)

    await expect(banner(page, 'This store is offline')).toContainText('Reason: Duplicate of another store')
  })
})

test.describe('the moderators\' review queue', () => {
  const REVIEWERS = ['moderator', 'admin'] as const
  const queue = (): Record<string, Rec[]> => ({
    StoreReport: [
      report('r-scam', THIRD.id, OWNER.user, 'scam', {note: 'Never delivered my order', createdAt: '2026-03-01T10:01:00.000Z'}),
      report('r-closed', MINE.id, OWNER.user2, 'closed', {createdAt: '2026-03-01T10:02:00.000Z'}),
    ],
    StoreSuggestion: [edit('s-name', MINE.id, OWNER.user2, 'name', MINE.name, 'Cosplayer Fabrics Utrecht', {note: 'That is on their invoices', createdAt: '2026-03-01T10:03:00.000Z'})],
    Location: [shopRow('loc-1', SHOP.id, 'utrecht', 12)],
    LocationSuggestion: [shopSuggestion('l-sug', SHOP.id, OWNER.user2, 'amersfoort', 5)],
    LocationFlag: [shopFlag('l-flag', 'loc-1', SHOP.id, OWNER.user2, 'closed')],
  })

  for (const reviewer of REVIEWERS) {
    test(`${reviewer} sees every kind in one list, each with its own decide buttons`, async ({page}) => {
      await seedFeedback(page, queue())
      await signInAsPersona(page, reviewer)
      await gotoInApp(page, ADMIN_PAGE)

      await expect(page.getByRole('heading', {level: 1, name: 'Store review'})).toBeVisible()
      await expect(page.getByRole('heading', {level: 2, name: 'Waiting for a decision (5)'})).toBeVisible()
      const reports = queueRows(page, 'Store report')
      await expect(reports).toHaveCount(2)
      await expect(reports.filter({hasText: 'Never delivered my order'})).toContainText(THIRD.name)
      await expect(reports.first().getByRole('button', {name: 'Confirm'})).toBeVisible()
      await expect(reports.first().getByRole('button', {name: 'Dismiss'})).toBeVisible()
      const edits = queueRows(page, 'Suggested edit')
      await expect(edits).toHaveCount(1)
      await expect(edits).toContainText('That is on their invoices')
      await expect(edits).toContainText('Cosplayer Fabrics Utrecht')
      await expect(edits.getByRole('button', {name: 'Accept'})).toBeVisible()
      await expect(edits.getByRole('button', {name: 'Decline'})).toBeVisible()
      await expect(queueRows(page, 'Suggested shop').getByRole('button', {name: 'Approve'})).toBeVisible()
      await expect(page.locator('main').getByRole('listitem').filter({hasText: 'Shop report'}).getByRole('button', {name: 'Remove shop'})).toBeVisible()
    })
  }

  test('the kind chips narrow the list, a second chip adds a kind, "All" brings everything back', async ({page}) => {
    await seedFeedback(page, queue())
    await signInAsPersona(page, 'moderator')
    await gotoInApp(page, ADMIN_PAGE)
    const filter = page.getByRole('group', {name: 'Filter by kind'})
    const all = filter.getByRole('button', {name: /^All/})
    const reportsChip = filter.getByRole('button', {name: /^Store reports/})
    const editsChip = filter.getByRole('button', {name: /^Suggested edits/})
    await expect(all).toContainText('5')
    await expect(reportsChip).toContainText('2')
    await expect(all).toHaveAttribute('aria-pressed', 'true')

    await reportsChip.click()
    await expect(reportsChip).toHaveAttribute('aria-pressed', 'true')
    await expect(all).toHaveAttribute('aria-pressed', 'false')
    await expect(page.getByRole('heading', {level: 2, name: 'Waiting for a decision (2)'})).toBeVisible()
    await expect(queueRows(page, 'Store report')).toHaveCount(2)
    await expect(queueRows(page, 'Suggested edit')).toHaveCount(0)

    await editsChip.click()
    await expect(page.getByRole('heading', {level: 2, name: 'Waiting for a decision (3)'})).toBeVisible()
    await expect(queueRows(page, 'Suggested edit')).toHaveCount(1)
    await expect(queueRows(page, 'Suggested shop')).toHaveCount(0)

    await all.click()
    await expect(page.getByRole('heading', {level: 2, name: 'Waiting for a decision (5)'})).toBeVisible()
  })

  for (const reviewer of REVIEWERS) {
    test(`${reviewer} confirms a scam report with a reason: the store is gone for visitors and the owner reads why`, async ({page}) => {
      await seedFeedback(page, queue())
      await signInAsPersona(page, reviewer)
      await gotoInApp(page, ADMIN_PAGE)

      const row = queueRows(page, 'Store report').filter({hasText: 'Never delivered my order'})
      await row.getByRole('button', {name: 'Confirm'}).click()
      await expect(row.getByText('Why does the store go offline?')).toBeVisible()
      // The report's own reason is picked to begin with; the moderator may choose another.
      await expect(row.getByRole('radio', {name: 'Scam or harmful'})).toBeChecked()
      await pick(row, 'Not a real store')
      await row.getByRole('textbox', {name: 'Note (optional)'}).fill('No chamber of commerce entry')
      await row.getByRole('button', {name: 'Confirm and take offline'}).click()

      await expect(queueRows(page, 'Store report')).toHaveCount(1)
      await expect(page.getByRole('heading', {level: 2, name: 'Waiting for a decision (4)'})).toBeVisible()
      expect(await liveStore(page, THIRD.id)).toMatchObject({published: false, unpublishedReason: 'not_a_store', unpublishedNote: 'No chamber of commerce entry'})

      // Visitors (the reporter too) lose the store...
      await switchPersonaInApp(page, 'user', `/stores/${THIRD.id}`)
      await expect(page.getByRole('heading', {level: 1, name: 'Page not found'})).toBeVisible()
      // ... and the owner reads why.
      await switchPersonaInApp(page, 'user2', `/stores/${THIRD.id}`)
      await expect(heading(page, THIRD.name)).toBeVisible()
      const notice = banner(page, 'This store is offline')
      await expect(notice).toContainText('Reason: Not a real store')
      await expect(notice).toContainText('Note from the moderator: No chamber of commerce entry')
    })
  }

  test('a confirmed duplicate report takes the store offline as a duplicate and the owner is pointed to the other store', async ({page}) => {
    await seedFeedback(page, {StoreReport: [report('r-dup', MINE.id, OWNER.user2, 'duplicate', {duplicateOfStoreId: OTHER.id, note: 'Same owner, same address'})]})
    await signInAsPersona(page, 'moderator')
    await gotoInApp(page, ADMIN_PAGE)

    const row = queueRows(page, 'Store report')
    await expect(row.getByRole('link', {name: OTHER.name})).toHaveAttribute('href', `/stores/${OTHER.id}`)
    await row.getByRole('button', {name: 'Confirm'}).click()
    await expect(row.getByRole('radio', {name: 'Duplicate of another store'})).toBeChecked()
    await row.getByRole('button', {name: 'Confirm and take offline'}).click()
    await expect(queueRows(page, 'Store report')).toHaveCount(0)

    await switchPersonaInApp(page, 'user', `/stores/${MINE.id}`)
    const notice = banner(page, 'This store is offline')
    await expect(notice).toContainText('Reason: Duplicate of another store')
    await expect(notice.getByRole('link', {name: 'View the other store'})).toHaveAttribute('href', `/stores/${OTHER.id}`)
  })

  test('a report that closes the store needs no reason: confirming it closes the store', async ({page}) => {
    await seedFeedback(page, queue())
    await signInAsPersona(page, 'moderator')
    await gotoInApp(page, ADMIN_PAGE)

    await queueRows(page, 'Store report').filter({hasText: MINE.name}).getByRole('button', {name: 'Confirm'}).click()

    await expect(queueRows(page, 'Store report')).toHaveCount(1)
    expect((await liveStore(page, MINE.id)).closedAt).toBeTruthy()
    await switchPersonaInApp(page, 'user2', `/stores/${MINE.id}`)
    await expect(banner(page, 'This store has closed')).toBeVisible()
  })

  test('dismissing a report in the queue leaves the store alone', async ({page}) => {
    await seedFeedback(page, queue())
    await signInAsPersona(page, 'moderator')
    await gotoInApp(page, ADMIN_PAGE)

    const row = queueRows(page, 'Store report').filter({hasText: 'Never delivered my order'})
    await row.getByRole('button', {name: 'Dismiss'}).click()
    await row.getByRole('button', {name: 'Dismiss report'}).click()

    await expect(queueRows(page, 'Store report')).toHaveCount(1)
    expect((await liveStore(page, THIRD.id)).published).toBe(true)
    expect(await mockRows(page, 'StoreReport')).toContainEqual(expect.objectContaining({id: 'r-scam', status: 'dismissed'}))
  })

  for (const reviewer of REVIEWERS) {
    test(`${reviewer} reads the handled reports: who handled each one, when, and the note they left`, async ({page}) => {
      await seedFeedback(page, {
        StoreReport: [
          report('r-old', MINE.id, OWNER.user2, 'closed', {
            note: 'I think this shop closed', status: 'dismissed', decidedBy: OWNER.admin, decidedAt: '2026-03-02T09:00:00.000Z',
            decisionNote: 'It is open: I was there yesterday',
          }),
          report('r-open', THIRD.id, OWNER.user, 'scam', {note: 'Still waiting'}),
        ],
      })
      await signInAsPersona(page, reviewer)
      await gotoInApp(page, ADMIN_PAGE)

      await page.getByRole('tab', {name: 'Handled reports'}).click()
      await expect(page.getByRole('heading', {level: 2, name: 'Handled reports (1)'})).toBeVisible()
      const handled = page.getByTestId('handled-report')
      await expect(handled).toHaveCount(1)
      await expect(handled).toContainText('Dismissed')
      await expect(handled).toContainText('I think this shop closed')
      await expect(handled).toContainText("Moderator's note: It is open: I was there yesterday")
      await expect(handled).toContainText(/Handled by \S+ on 02 Mar 2026/)
      // The report that still waits is not part of the history.
      await expect(handled).not.toContainText('Still waiting')
    })
  }

  test('a report decided in the queue shows up under Handled reports with the note and the moderator', async ({page}) => {
    await seedFeedback(page, queue())
    await signInAsPersona(page, 'moderator')
    await gotoInApp(page, ADMIN_PAGE)

    const row = queueRows(page, 'Store report').filter({hasText: 'Never delivered my order'})
    await row.getByRole('button', {name: 'Dismiss'}).click()
    await row.getByLabel('Note (optional)').fill('Checked: the order did arrive')
    await row.getByRole('button', {name: 'Dismiss report'}).click()
    await expect(queueRows(page, 'Store report')).toHaveCount(1)

    await page.getByRole('tab', {name: 'Handled reports'}).click()
    const handled = page.getByTestId('handled-report')
    await expect(handled).toHaveCount(1)
    await expect(handled).toContainText('Never delivered my order')
    await expect(handled).toContainText("Moderator's note: Checked: the order did arrive")
    await expect(handled).toContainText(/Handled by Moderator on/)
  })

  test('with nothing handled yet the Handled tab says so', async ({page}) => {
    await seedFeedback(page, queue())
    await signInAsPersona(page, 'moderator')
    await gotoInApp(page, ADMIN_PAGE)
    await page.getByRole('tab', {name: 'Handled reports'}).click()
    await expect(page.getByText('No reports handled yet')).toBeVisible()
  })

  test('accepting a suggested edit in the queue changes the live store', async ({page}) => {
    await seedFeedback(page, queue())
    await signInAsPersona(page, 'moderator')
    await gotoInApp(page, ADMIN_PAGE)

    await queueRows(page, 'Suggested edit').getByRole('button', {name: 'Accept'}).click()

    await expect(queueRows(page, 'Suggested edit')).toHaveCount(0)
    expect((await liveStore(page, MINE.id)).name).toBe('Cosplayer Fabrics Utrecht')
    await switchPersonaInApp(page, 'user2', `/stores/${MINE.id}`)
    await expect(heading(page, 'Cosplayer Fabrics Utrecht')).toBeVisible()
    await expect(rowWith(myCard(page), 'Suggested change: Name')).toContainText('Accepted')
  })

  test('declining a suggested edit in the queue asks why, and the author reads it', async ({page}) => {
    await seedFeedback(page, queue())
    await signInAsPersona(page, 'admin')
    await gotoInApp(page, ADMIN_PAGE)

    const row = queueRows(page, 'Suggested edit')
    await row.getByRole('button', {name: 'Decline'}).click()
    await pick(row, 'This is not appropriate')
    await row.getByRole('button', {name: 'Decline suggestion'}).click()

    await expect(queueRows(page, 'Suggested edit')).toHaveCount(0)
    expect((await liveStore(page, MINE.id)).name).toBe(MINE.name)
    await switchPersonaInApp(page, 'user2', `/stores/${MINE.id}`)
    await expect(rowWith(myCard(page), 'Suggested change: Name')).toContainText('Declined: This is not appropriate')
  })

  test('an empty queue says nothing is waiting', async ({page}) => {
    await seedFeedback(page)
    await signInAsPersona(page, 'moderator')
    await gotoInApp(page, ADMIN_PAGE)

    await expect(page.getByText('Nothing is waiting')).toBeVisible()
  })

  // Who may open the queue: moderators and admins. Guests sign in first, members are turned away.
  test('a guest is sent to sign in before the queue', async ({page}) => {
    await seedFeedback(page, queue())
    await page.goto(ADMIN_PAGE)

    await expect(page).toHaveURL(/\/login\?redirect=(%2F|\/)admin(%2F|\/)stores(%2F|\/)review/)
    await expect(queueRows(page, 'Store report')).toHaveCount(0)
  })

  for (const persona of ['user', 'user2'] as const) {
    test(`${persona} (a plain member) gets 403 on the queue and sees no decide button${persona === 'user' ? ' @smoke' : ''}`, async ({page}) => {
      await seedFeedback(page, queue())
      await signInAsPersona(page, persona)
      await page.goto(ADMIN_PAGE)

      await expect(page).toHaveURL('/403')
      await expect(queueRows(page, 'Store report')).toHaveCount(0)
      await expect(page.getByRole('button', {name: 'Confirm'})).toHaveCount(0)
    })
  }
})

test.describe('taking a store offline', () => {
  const unpublishButton = (page: Page) => page.getByRole('button', {name: 'Unpublish store'}).first()
  const reasonDialog = (page: Page) => page.getByRole('dialog', {name: 'Why does this store go offline?'})

  async function openEditor(page: Page, persona: Persona, place: Place) {
    await signInAsPersona(page, persona)
    await gotoInApp(page, `/stores/${place.id}/edit`)
    await expect(page.getByRole('textbox', {name: 'Store Name'})).toHaveValue(place.name)
  }

  test('a moderator unpublishing somebody else\'s store in the editor must give a reason; the owner then reads it', async ({page}) => {
    await seedFeedback(page)
    await openEditor(page, 'moderator', MINE)

    await unpublishButton(page).click()
    const dialog = reasonDialog(page)
    await expect(dialog.getByText('The owner sees the reason and your note.')).toBeVisible()
    await pick(dialog, 'Not a real store')
    await dialog.getByRole('textbox', {name: 'Note for the owner (optional)'}).fill('Looks made up')
    await dialog.getByRole('button', {name: 'Unpublish', exact: true}).click()

    await expect(dialog).toHaveCount(0)
    await expect.poll(async () => (await liveStore(page, MINE.id)).published).toBe(false)
    expect(await liveStore(page, MINE.id)).toMatchObject({unpublishedReason: 'not_a_store', unpublishedNote: 'Looks made up'})

    await switchPersonaInApp(page, 'user', `/stores/${MINE.id}/edit`)
    await expect(banner(page, 'This store is offline')).toContainText('Reason: Not a real store')
    await expect(banner(page, 'This store is offline')).toContainText('Note from the moderator: Looks made up')
    await gotoInApp(page, `/stores/${MINE.id}`)
    await expect(banner(page, 'This store is offline')).toContainText('Reason: Not a real store')
    await switchPersonaInApp(page, 'user2', `/stores/${MINE.id}`)
    await expect(page.getByRole('heading', {level: 1, name: 'Page not found'})).toBeVisible()
  })

  test('cancelling the reason dialog leaves the store published', async ({page}) => {
    await seedFeedback(page)
    await openEditor(page, 'moderator', MINE)

    await unpublishButton(page).click()
    await reasonDialog(page).getByRole('button', {name: 'Cancel'}).click()

    await expect(reasonDialog(page)).toHaveCount(0)
    expect((await liveStore(page, MINE.id)).published).toBe(true)
  })

  test('an owner unpublishing their own store gets a plain question, no reason, and no banner afterwards', async ({page}) => {
    await seedFeedback(page)
    await openEditor(page, 'user', MINE)

    await unpublishButton(page).click()
    await expect(reasonDialog(page)).toHaveCount(0)
    const dialog = page.getByRole('dialog', {name: /^Unpublish this store\?/})
    await expect(dialog.getByRole('radio')).toHaveCount(0)
    await dialog.getByRole('button', {name: 'Unpublish', exact: true}).click()

    await expect.poll(async () => (await liveStore(page, MINE.id)).published).toBe(false)
    expect((await liveStore(page, MINE.id)).unpublishedReason).toBeUndefined()
    await expect(banner(page, 'This store is offline')).toHaveCount(0)
  })

  test('a moderator unpublishing their own store gives no reason either', async ({page}) => {
    await seedFeedback(page, {Store: [store(SHOP), store(MINE, {owner: OWNER.moderator}), store(OTHER)]})
    await openEditor(page, 'moderator', MINE)

    await unpublishButton(page).click()

    await expect(reasonDialog(page)).toHaveCount(0)
    await expect(page.getByRole('dialog', {name: /^Unpublish this store\?/})).toBeVisible()
  })

  test('an admin unpublishing somebody else\'s store from the All stores list gives a reason; the owner reads it', async ({page}) => {
    await seedFeedback(page)
    await signInAsPersona(page, 'admin')
    await gotoInApp(page, '/admin/stores')
    const row = page.getByRole('row', {name: new RegExp(MINE.name)})
    await expect(row).toContainText('Published')

    await row.getByRole('button', {name: 'Unpublish'}).click()
    const dialog = reasonDialog(page)
    await pick(dialog, 'Duplicate of another store')
    await dialog.getByRole('button', {name: 'Unpublish', exact: true}).click()

    await expect(row).toContainText('Draft')
    expect(await liveStore(page, MINE.id)).toMatchObject({published: false, unpublishedReason: 'duplicate'})
    await switchPersonaInApp(page, 'user', `/stores/${MINE.id}`)
    await expect(banner(page, 'This store is offline')).toContainText('Reason: Duplicate of another store')
  })

  test('an admin unpublishing their own store from the list is not asked for a reason', async ({page}) => {
    await seedFeedback(page)
    await signInAsPersona(page, 'admin')
    await gotoInApp(page, '/admin/stores')
    const row = page.getByRole('row', {name: new RegExp(SHOP.name)})

    await row.getByRole('button', {name: 'Unpublish'}).click()

    await expect(row).toContainText('Draft')
    await expect(reasonDialog(page)).toHaveCount(0)
    expect((await liveStore(page, SHOP.id)).unpublishedReason).toBeUndefined()
  })

  test('a member cannot open the editor of somebody else\'s store, so cannot unpublish it', async ({page}) => {
    await seedFeedback(page)
    await signInAsPersona(page, 'user2')
    await page.goto(`/stores/${MINE.id}/edit`)

    await expect(page).toHaveURL('/403')
    await expect(unpublishButton(page)).toHaveCount(0)
  })

  test('a guest cannot open the editor either', async ({page}) => {
    await seedFeedback(page)
    await page.goto(`/stores/${MINE.id}/edit`)

    await expect(page).toHaveURL(/\/login\?redirect=/)
  })
})

test.describe('the editor and an accepted suggestion', () => {
  const draftOf = (description: string): Rec => ({
    entityType: 'Store', entityId: MINE.id, isNew: false, assetKeys: [], owner: OWNER.user, createdAt: STAMP, updatedAt: STAMP,
    payload: JSON.stringify({
      url: `https://${MINE.id}.example.org`, name: MINE.name, description, faviconUrl: '', priceRange: null, tagIds: ['st-fabric'],
      shippingTime: null, shipFrom: [], paymentMethods: ['ideal'], customerServiceLanguages: [],
    }),
  })
  const NEW_DESCRIPTION = 'Satin and wool for costumes.'
  const suggested = () => edit('s1', MINE.id, OWNER.user2, 'description', DESCRIPTION[MINE.id], NEW_DESCRIPTION)

  test('the owner has a draft with its own description: accepting says the draft overrides the suggestion', async ({page}) => {
    await seedFeedback(page, {Draft: [draftOf('Our own words about satin.')], StoreSuggestion: [suggested()]})
    await openStoreAs(page, 'user', MINE)
    await rowWith(waitingCard(page), 'Suggested change: Description').getByRole('button', {name: 'Accept'}).click()
    await expect(waitingCard(page)).toHaveCount(0)

    await gotoInApp(page, `/stores/${MINE.id}/edit`)

    await expect(page.getByRole('textbox', {name: 'Store Name'})).toHaveValue(MINE.name)
    const notice = page.getByRole('status').filter({hasText: 'Changed by a suggestion: Description'})
    await expect(notice).toContainText('your draft overrides the suggestion when you publish')
    await expect(page.getByRole('textbox', {name: 'Description'})).toHaveText('Our own words about satin.')
  })

  test('the draft did not touch that field: it takes the suggestion and no notice appears', async ({page}) => {
    await seedFeedback(page, {Draft: [draftOf(DESCRIPTION[MINE.id])], StoreSuggestion: [suggested()]})
    await openStoreAs(page, 'user', MINE)
    await rowWith(waitingCard(page), 'Suggested change: Description').getByRole('button', {name: 'Accept'}).click()
    await expect(waitingCard(page)).toHaveCount(0)

    await gotoInApp(page, `/stores/${MINE.id}/edit`)

    await expect(page.getByRole('textbox', {name: 'Store Name'})).toHaveValue(MINE.name)
    await expect(page.getByRole('textbox', {name: 'Description'})).toHaveText(NEW_DESCRIPTION)
    await expect(page.getByText(/Changed by a suggestion/)).toHaveCount(0)
  })

  test('a draft marked with conflicting fields shows the notice naming them', async ({page}) => {
    await seedFeedback(page, {Draft: [{...draftOf('Our own words'), conflictFields: ['description', 'name']}]})
    await signInAsPersona(page, 'user')
    await gotoInApp(page, `/stores/${MINE.id}/edit`)

    await expect(page.getByRole('status').filter({hasText: 'Changed by a suggestion: Description, Name'})).toBeVisible()
  })

  test('no conflict, no notice', async ({page}) => {
    await seedFeedback(page, {Draft: [draftOf('Our own words')]})
    await signInAsPersona(page, 'user')
    await gotoInApp(page, `/stores/${MINE.id}/edit`)

    await expect(page.getByRole('textbox', {name: 'Description'})).toHaveText('Our own words')
    await expect(page.getByText(/Changed by a suggestion/)).toHaveCount(0)
  })
})

test.describe('too many reports in a short time', () => {
  test('the report dialog says to wait, stays open and saves nothing', async ({page}) => {
    await seedFeedback(page)
    await openStoreAs(page, 'user2', SHOP)
    await page.evaluate(() => window.__E2E_MOCK__?.setFlags({forceStoreFeedbackRateLimit: true}))

    const dialog = await sendReport(page, 'Something else', 'Again')

    await expect(dialog.getByRole('alert')).toHaveText('That is a lot in a short time. Try again in 30 seconds.')
    await expect(dialog).toBeVisible()
    await expect(myCard(page)).toHaveCount(0)
    expect(await mockRows(page, 'StoreReport')).toHaveLength(0)
  })

  test('the suggestion dialog says to wait, stays open and saves nothing', async ({page}) => {
    await seedFeedback(page)
    await openStoreAs(page, 'user2', SHOP)
    await page.evaluate(() => window.__E2E_MOCK__?.setFlags({forceStoreFeedbackRateLimit: true}))

    const dialog = await startSuggestion(page, 'Name', 'Verfhuis Zuid')
    await dialog.getByRole('button', {name: 'Send suggestion'}).click()

    await expect(dialog.getByRole('alert')).toHaveText('That is a lot in a short time. Try again in 30 seconds.')
    await expect(dialog).toBeVisible()
    expect(await mockRows(page, 'StoreSuggestion')).toHaveLength(0)
  })
})
