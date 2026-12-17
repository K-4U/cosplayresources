import type {Page} from '@playwright/test'
import {expect, test} from './fixtures/mock-mode'
import {signInAsPersona, type Persona} from './helpers/personas'

/**
 * The mock's data layer enforces the schema's authorization rules (`src/testing/e2e-mock/authRules.ts`, read from
 * `amplify/`), like AppSync: nobody reaches data the rules do not give them. These specs call the model API directly
 * (`window.__E2E_MOCK__.callModel`), because the UI stops a forbidden action before it gets that far. Every deny has an
 * allow beside it, so a test cannot pass just because everything is refused. The policy itself is asserted in
 * `tests/unit/schema-auth.test.ts`.
 */
type Result = {data: unknown; errors?: Array<{message: string}>}
type Op = 'list' | 'get' | 'create' | 'update' | 'delete'

const NOW = new Date().toISOString()
const MAKER2 = 'mock-user-other' // persona `user2`
const stamp = {createdAt: NOW, updatedAt: NOW}

const seeded = {
  Comment: [{id: 'comment-maker2', tipId: 'tip-1', content: 'A comment by maker2', owner: MAKER2, ...stamp}],
  TipFavourite: [{id: 'fav-maker2', tipId: 'tip-1', owner: MAKER2, ...stamp}],
}

/** Opens the app as the persona and runs one model call as them. A persona switch reloads the page, so the seed is back every time. */
async function call(page: Page, persona: Persona, model: string, op: Op, input?: Record<string, unknown>): Promise<Result> {
  await page.addInitScript((records) => {
    const current = window.__E2E_MOCK_SEED__ ?? {}
    window.__E2E_MOCK_SEED__ = {...current, recordsByModel: {...current.recordsByModel, ...(records as never)}}
  }, seeded)
  await page.goto('/')
  await signInAsPersona(page, persona)
  return page.evaluate(([m, o, i]) => window.__E2E_MOCK__!.callModel!(m as string, o as Op, i as Record<string, unknown>), [model, op, input] as const)
}

const refused = (result: Result, op: string, model: string) => {
  expect(result.errors?.[0]?.message).toBe(`Not Authorized to access ${op} on type ${model}`)
}
const accepted = (result: Result) => {
  expect(result.errors).toBeUndefined()
}

test.describe('mock data auth: what the schema rules refuse', () => {
  test('a guest reads comments but cannot write one; tips are not readable or writable', async ({page}) => {
    accepted(await call(page, 'guest', 'Comment', 'list'))
    refused(await call(page, 'guest', 'Comment', 'create', {content: 'x', tipId: 'tip-1'}), 'create', 'Comment')
    refused(await call(page, 'guest', 'Tip', 'list'), 'read', 'Tip')
    refused(await call(page, 'guest', 'Tip', 'create', {title: 'x'}), 'create', 'Tip')
  })

  test('a member creates and edits their own tip, not somebody else\'s, and nobody hard-deletes', async ({page}) => {
    accepted(await call(page, 'user', 'Tip', 'create', {id: 'own-tip', title: 'Mine', slug: 'mine'}))
    refused(await call(page, 'user', 'Tip', 'update', {id: 'tip-1', title: 'Hijacked'}), 'update', 'Tip')
    refused(await call(page, 'user', 'Tip', 'delete', {id: 'tip-1'}), 'delete', 'Tip')
    // The owner of a row may edit it: tip-1 belongs to the admin.
    accepted(await call(page, 'admin', 'Tip', 'update', {id: 'tip-1', title: 'Edited by the owner'}))
    refused(await call(page, 'admin', 'Tip', 'delete', {id: 'tip-1'}), 'delete', 'Tip')
  })

  test('a member edits their own comment, not another member\'s; a moderator edits any; delete is disabled for everyone', async ({page}) => {
    refused(await call(page, 'user', 'Comment', 'update', {id: 'comment-maker2', content: 'Hijacked'}), 'update', 'Comment')
    accepted(await call(page, 'user2', 'Comment', 'update', {id: 'comment-maker2', content: 'Edited by the author'}))
    accepted(await call(page, 'moderator', 'Comment', 'update', {id: 'comment-maker2', content: 'Moderated'}))
    refused(await call(page, 'user2', 'Comment', 'delete', {id: 'comment-maker2'}), 'delete', 'Comment')
    refused(await call(page, 'admin', 'Comment', 'delete', {id: 'comment-maker2'}), 'delete', 'Comment')
  })

  test('favourites are private: only their owner and admins read them', async ({page}) => {
    const own = await call(page, 'user2', 'TipFavourite', 'list')
    accepted(own)
    expect(own.data).toHaveLength(1)
    const admin = await call(page, 'admin', 'TipFavourite', 'list')
    accepted(admin)
    expect(admin.data).toHaveLength(1)
    // Another member lists without error but sees nothing of maker2's; their own row is out of reach too.
    const other = await call(page, 'user', 'TipFavourite', 'list')
    accepted(other)
    expect(other.data).toHaveLength(0)
    expect((await call(page, 'user', 'TipFavourite', 'get', {id: 'fav-maker2'})).data).toBeNull()
    refused(await call(page, 'user', 'TipFavourite', 'update', {id: 'fav-maker2', tipId: 'tip-2'}), 'update', 'TipFavourite')
    refused(await call(page, 'guest', 'TipFavourite', 'list'), 'read', 'TipFavourite')
    // Staff get no read on other people's favourites either: a moderator lists like any member, their own rows only.
    const moderator = await call(page, 'moderator', 'TipFavourite', 'list')
    accepted(moderator)
    expect(moderator.data).toHaveLength(0)
  })

  test('news is for admins only: members and moderators neither read nor write it', async ({page}) => {
    refused(await call(page, 'guest', 'NewsItem', 'list'), 'read', 'NewsItem')
    refused(await call(page, 'user', 'NewsItem', 'list'), 'read', 'NewsItem')
    refused(await call(page, 'moderator', 'NewsItem', 'update', {id: 'news-1', title: 'Changed'}), 'update', 'NewsItem')
    accepted(await call(page, 'admin', 'NewsItem', 'update', {id: 'news-1', title: 'Changed by an admin'}))
  })

  test('audit log rows: staff read them, nobody else, and nobody writes', async ({page}) => {
    accepted(await call(page, 'moderator', 'AuditLog', 'list'))
    refused(await call(page, 'user', 'AuditLog', 'list'), 'read', 'AuditLog')
    refused(await call(page, 'guest', 'AuditLog', 'list'), 'read', 'AuditLog')
    refused(await call(page, 'admin', 'AuditLog', 'create', {id: 'x'}), 'create', 'AuditLog')
  })
})
