import {expect, test, type Locator, type Page} from '@playwright/test'
import {signInAsPersona, type Persona} from './personas'

/** Ids of the seeded mock users (src/testing/e2e-mock/state.ts), for `owner` of seeded records. */
export const OWNER = {
  admin: 'mock-user-admin',
  moderator: 'mock-user-moderator',
  user: 'mock-user-editor', // persona `user` = cosplayer
  user2: 'mock-user-other', // persona `user2` = maker2
} as const

type Json = string | number | boolean | null | Json[] | {[key: string]: Json | undefined}
type Rec = {[key: string]: Json | undefined}

const stamp = (offsetMinutes: number) => new Date(Date.UTC(2026, 0, 10, 12, offsetMinutes)).toISOString()

/** A published tip with every field filled, so list and detail have something to show. */
export function tipRecord(overrides: Rec & {id: string; title: string; owner: string}): Rec {
  return {
    content: `Content of ${overrides.title}`,
    published: true,
    tagIds: ['tt-paint'],
    skillLevel: 2,
    timeRequired: 'short',
    budgetImpact: 'cheap',
    requiredMaterials: ['EVA foam'],
    safetyWarnings: [],
    createdAt: stamp(1),
    updatedAt: stamp(1),
    ...overrides,
  }
}

export function commentRecord(overrides: Rec & {id: string; content: string; owner: string; tipId: string}): Rec {
  return {createdAt: stamp(5), updatedAt: stamp(5), ...overrides}
}

/** Two tags so a tag filter can tell tips apart (the default seed has only "Painting"). */
export const TAGS: Rec[] = [
  {id: 'tt-paint', name: 'Painting', slug: 'painting', color: '#5c6b3c', categoryId: 'ttc-techniques', createdAt: stamp(0), updatedAt: stamp(0)},
  {id: 'tt-sand', name: 'Sanding', slug: 'sanding', color: '#b5502f', categoryId: 'ttc-techniques', createdAt: stamp(0), updatedAt: stamp(0)},
]

/** The tips the twins work on: one by `user`, one by `user2`. */
export const OWN_TIP = tipRecord({
  id: 'tip-own',
  title: 'Cosplayer sanding trick',
  content: 'Sand foam edges with a rotary tool.',
  owner: OWNER.user,
  tagIds: ['tt-sand'],
  createdAt: stamp(3),
})
export const OTHER_TIP = tipRecord({
  id: 'tip-other',
  title: 'Maker contour shading',
  content: 'Shade contours with a dry brush.',
  owner: OWNER.user2,
  createdAt: stamp(2),
})

/** Replaces whole mock models before the app starts (survives every `page.goto` of the test). */
export async function seed(page: Page, recordsByModel: Record<string, Rec[]>) {
  await page.addInitScript((records) => {
    ;(window as any).__E2E_MOCK_SEED__ = {recordsByModel: records}
  }, recordsByModel as Record<string, unknown>)
}

export const seedTips = (page: Page, extra: Record<string, Rec[]> = {}, tips: Rec[] = [OWN_TIP, OTHER_TIP]) =>
  seed(page, {Tip: tips, TipTag: TAGS, ...extra})

/** What the mock backend holds right now (the UI is the subject of the tests; this only proves "nothing was created"). */
export async function mockRecords(page: Page, model: string): Promise<Rec[]> {
  return page.evaluate((name) => (window as any).__E2E_MOCK__.getState().data.recordsByModel[name] ?? [], model)
}

/**
 * Navigates inside the running app (history + popstate, which the router listens to). A `page.goto` wipes the
 * in-memory mock, so flows that must keep what was just created use this.
 */
export async function gotoInApp(page: Page, path: string) {
  const urlPattern = new RegExp(`${path.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(\\?.*)?$`)
  // Retried as a unit: right after `page.goto` the router may still be finishing its initial navigation, which ends
  // with a `replaceState` to the landing URL and would swallow a single pushState (seen on slow WebKit runs).
  await expect(async () => {
    await page.evaluate((to) => {
      window.history.pushState({}, '', to)
      window.dispatchEvent(new PopStateEvent('popstate', {state: null}))
    }, path)
    await expect(page).toHaveURL(urlPattern, {timeout: 1500})
  }).toPass({timeout: 10_000})
}

/** Switches the signed-in mock user WITHOUT reloading, so records created so far survive. */
export async function switchPersonaInApp(page: Page, persona: Persona, path: string) {
  if (persona === 'guest') throw new Error('a guest needs a reload (page.goto after signInAsPersona): the app keeps the old user in memory')
  const username = {user: 'cosplayer', user2: 'maker2', admin: 'admin', moderator: 'moderator'}[persona]
  await page.evaluate((name) => (window as any).__E2E_MOCK__.setCurrentUser(name), username)
  // Leave the page first so the router re-reads the session on the next navigation.
  await gotoInApp(page, '/')
  await gotoInApp(page, path)
}

/**
 * Members (`user`, `user2`) must carry the Cognito group `User` (real accounts get it on sign-up), otherwise they hold
 * read-only rights and cannot do what a member can. While the mock lacks it, tests that need it are parked instead of
 * failing. A moderator may manage tips and comments without it, but only needs it to POST comments
 * (`needsUserGroup`). Call after `signInAsPersona`.
 */
export async function requireMemberGroup(page: Page, persona: Persona, needsUserGroup = persona === 'user' || persona === 'user2') {
  if (!needsUserGroup || persona === 'guest' || persona === 'admin') return
  const groups: string[] = await page.evaluate(() => {
    const state = (window as any).__E2E_MOCK__.getState()
    return state.auth.usersById[state.auth.currentUserId]?.groups ?? []
  })
  test.fixme(
    !groups.includes('User'),
    `NEEDS MOCK: persona "${persona}" has no Cognito group "User" in src/testing/e2e-mock/state.ts (cosplayer, maker2: groups ['User']; moderator: ['User','Moderator']), so it cannot do what a member can`,
  )
}

export async function signInRequiringMember(page: Page, persona: Persona, needsUserGroup?: boolean) {
  await signInAsPersona(page, persona)
  await requireMemberGroup(page, persona, needsUserGroup)
}

// --- Tip detail / list ----------------------------------------------------------------------------------------------

export const tipHeading = (page: Page, title: string) => page.getByRole('heading', {level: 1, name: title})
/** A tip's card in the tips list (scoped to the results, so the "related tips" sidebar of a leaving detail page never doubles it). */
export const tipCard = (page: Page, name: string | RegExp) => page.getByRole('region', {name: 'Tip results'}).getByRole('link', {name})

/** The "more options" menu of a tip detail page holds Edit (a link) and Delete (a plain list item: it carries no role). */
export async function openTipMenu(page: Page) {
  await page.getByRole('button', {name: 'More options'}).click()
}
export const tipMenuEdit = (page: Page) => page.getByRole('link', {name: 'Edit', exact: true})
export const tipMenuDelete = (page: Page) => page.getByRole('listitem').filter({hasText: /^Delete$/})

// --- Comments -------------------------------------------------------------------------------------------------------

/** One comment's own body (not its replies). Comments have no accessible role, so this is the one structural selector. */
export const commentBody = (page: Page, text: string): Locator => page.locator('.comment-body', {hasText: text})

const MORE_ACTIONS = /^(More actions|Meer acties)$/

const commentMenuItem = (card: Locator, name: string | RegExp) =>
  card.page().locator('.v-overlay--active .v-list-item').filter({hasText: typeof name === 'string' ? new RegExp(`^${name}$`) : name})

/** Whether a comment card offers an action: inline in the row when the card is wide, otherwise in its "More actions" menu. */
export async function hasCommentAction(card: Locator, name: string | RegExp): Promise<boolean> {
  if (await card.getByRole('button', {name, exact: typeof name === 'string'}).count()) return true
  const more = card.getByRole('button', {name: MORE_ACTIONS})
  if (!(await more.count())) return false
  // The first click can land while the card is still re-rendering (comments load in waves) and be swallowed: click again until the menu is open.
  await expect(async () => {
    if (!(await card.page().locator('.v-overlay--active .v-list-item').count())) await more.click()
    await expect(card.page().locator('.v-overlay--active .v-list-item').first()).toBeVisible({timeout: 1000})
  }).toPass({timeout: 10000})
  const found = (await commentMenuItem(card, name).count()) > 0
  await card.page().keyboard.press('Escape')
  await expect(card.page().locator('.v-overlay--active .v-list-item')).toHaveCount(0)
  return found
}

/** Clicks a comment action wherever the card currently shows it (see `hasCommentAction`). */
export async function clickCommentAction(card: Locator, name: string | RegExp) {
  const inline = card.getByRole('button', {name, exact: typeof name === 'string'})
  if (await inline.count()) return inline.click()
  await card.getByRole('button', {name: MORE_ACTIONS}).click()
  await commentMenuItem(card, name).click()
}

export async function postComment(page: Page, text: string) {
  await page.getByRole('textbox', {name: 'Add your thoughts...'}).click()
  await page.getByRole('textbox', {name: 'Add your thoughts...'}).last().fill(text)
  await page.getByRole('button', {name: 'Post Comment'}).click()
}
