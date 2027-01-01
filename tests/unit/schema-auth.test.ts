import {readFileSync} from 'node:fs'
import {basename, dirname} from 'node:path'
import {describe, expect, it} from 'vitest'
import {allows, ALL_OPS, readSchemaAuth, readSchemaSource, SCHEMA_COMPOSER, schemaFragmentFiles, type Caller, type Op} from './helpers/schemaAuth'

/**
 * The BACKEND authorization policy, asserted from the data schema (read statically, nothing is deployed): the composer amplify/data/resource.ts and the
 * per-module fragments amplify/modules/<module>/data.ts.
 * This is the twin of tests/unit/ability.test.ts: that one proves what the UI offers, this one proves what the API
 * enforces. The mock e2e suite can only prove the former.
 *
 * "owner" = a signed-in user acting on a record they own; "user" = a signed-in user acting on someone else's.
 * Vitest's `it.fails` marks a KNOWN DEVIATION from the intended policy: it passes while the deviation exists and turns
 * red the moment it is fixed, so the marker gets removed instead of rotting.
 */
type Access = {
  guest: Op[]
  user: Op[]
  owner: Op[]
  moderator: Op[]
  admin: Op[]
}
const FULL: Op[] = ['create', 'read', 'update', 'delete']
const NO_DELETE: Op[] = ['create', 'read', 'update'] // nothing is ever hard-deleted: raw delete is disabled on the model
const SEALED: Op[] = [] // nothing

const MODELS: Record<string, Access & {known?: Partial<Record<keyof Access, string>>}> = {
  // Public read, owner edits own, Admin everything. Moderators are plain members here (decided 2026-11-29: no edit/delete of other people's profiles).
  Profile: {guest: ['read'], user: ['create', 'read'], owner: FULL, moderator: ['create', 'read'], admin: FULL},
  // Per-module user preferences: private to the owner, no Admin rule (an Admin-group list() would return everyone's rows).
  ModuleSettings: {guest: SEALED, user: ['create'], owner: FULL, moderator: ['create'], admin: ['create']},
  StoreTag: {guest: ['read'], user: ['create', 'read'], owner: ['create', 'read'], moderator: ['create', 'read'], admin: NO_DELETE},
  TipTag: {guest: ['read'], user: ['create', 'read'], owner: ['create', 'read'], moderator: ['create', 'read'], admin: NO_DELETE},
  StoreTagCategory: {guest: ['read'], user: ['read'], owner: ['read'], moderator: ['read'], admin: NO_DELETE},
  TipTagCategory: {guest: ['read'], user: ['read'], owner: ['read'], moderator: ['read'], admin: NO_DELETE},
  MaterialMapping: {guest: ['read'], user: ['read'], owner: ['read'], moderator: ['read'], admin: FULL},
  // Store / Tip / NewsItem: no public model read; guests and users read through the public<Model>(s) queries (generic/publicRead.ts)
  Store: {guest: SEALED, user: ['create'], owner: NO_DELETE, moderator: NO_DELETE, admin: NO_DELETE},
  Tip: {guest: SEALED, user: ['create'], owner: NO_DELETE, moderator: NO_DELETE, admin: NO_DELETE},
  // Raw delete is disabled on the model: deleting goes through softDeleteComment (audits + anonymises atomically).
  // `deleted` and `owner` are also read-only fields, so a client can't fake or skip the delete.
  Comment: {
    guest: ['read'], user: ['create', 'read'], owner: ['create', 'read', 'update'],
    moderator: ['create', 'read', 'update'], admin: ['create', 'read', 'update'],
  },
  // News is admin-only (decided 2026-12-14; may change later).
  NewsItem: {guest: SEALED, user: SEALED, owner: SEALED, moderator: SEALED, admin: NO_DELETE},
  // Raw delete is disabled on the model: removal goes through the removeFeaturedCosplay mutation.
  FeaturedCosplay: {
    guest: ['read'], user: ['read'], owner: ['read'],
    moderator: ['create', 'read', 'update'], admin: ['create', 'read', 'update'],
  },
  Vote: {guest: ['read'], user: ['create', 'read'], owner: FULL, moderator: ['create', 'read'], admin: FULL},
  // Favourites are private: nobody but the owner (and admins) can even read them.
  TipFavourite: {guest: SEALED, user: ['create'], owner: FULL, moderator: ['create'], admin: FULL},
  StoreFavourite: {guest: SEALED, user: ['create'], owner: FULL, moderator: ['create'], admin: FULL},
  // One row per recipient. The notifications Lambda creates and stamps rows through AppSync (schema-level
  // `allow.resource`, IAM only), so no signed-in caller can create one; the owner reads, marks read and deletes their own.
  Notification: {guest: SEALED, user: SEALED, owner: ['read', 'update', 'delete'], moderator: SEALED, admin: SEALED},
  // Written only by Lambdas (the audit-stream and the transactional ones), never by a client: read-only for staff.
  AuditLog: {guest: SEALED, user: SEALED, owner: SEALED, moderator: ['read'], admin: ['read']},
  // Shop addresses (branches) of a store, closed ones too: public. Raw writes are disabled: only the store-locations Lambda (the owner's
  // and the moderators' direct add) and the feedback Lambda (a confirmed report, an accepted suggested shop) write them.
  Location: {guest: ['read'], user: ['read'], owner: ['read'], moderator: ['read'], admin: ['read']},
  // Reports and suggested edits on a target of any module. Raw writes are disabled on both: only the feedback Lambda writes them.
  // Private to the author and the moderators; the target's owner reads through the `targetFeedback` query.
  Report: {guest: SEALED, user: SEALED, owner: ['read'], moderator: ['read'], admin: ['read']},
  Suggestion: {guest: SEALED, user: SEALED, owner: ['read'], moderator: ['read'], admin: ['read']},
  // Working copies of tips, stores and news (never-published items live ONLY here). Private: no public read.
  // The author, moderators and admins can read and write; everyone else can only create their own.
  Draft: {guest: SEALED, user: ['create'], owner: NO_DELETE, moderator: NO_DELETE, admin: NO_DELETE},
}

/** Custom queries / mutations: who may call them at all. */
type Audience = 'public' | 'signed-in' | 'moderator+' | 'admin'
const OPERATIONS: Record<string, Audience> = {
  checkAvailability: 'public', // sign-up asks "is this username free?" before an account exists
  checkInvite: 'public', // closed beta: a person without an account checks their invite code; answers only a status
  listInvites: 'admin', // the Lambda checks Admin again
  createInvite: 'admin',
  revokeInvite: 'admin',
  // Store and tip tags: what uses one, merging and deleting; the Lambda checks Admin again.
  tagUsage: 'admin',
  mergeTags: 'admin',
  deleteTag: 'admin',
  listGroupMembers: 'admin', // badges/pills read `Profile.publicGroups` instead (mirrored by setUserGroup/setOwnGroup); kept as Admin-only tooling
  search: 'public', // site-wide search; guests get stricter limits inside the Lambda
  fetchUrlMetadata: 'signed-in',
  findLinkCandidate: 'signed-in',
  linkFederatedAccount: 'signed-in',
  setOwnGroup: 'signed-in', // the Lambda only touches groups flagged selfAssignable in groups.ts
  setInitialPassword: 'signed-in',
  notifyPasswordChanged: 'signed-in',
  disableOwnMfa: 'signed-in', // the `mfa` Lambda only ever acts on the caller's own account
  resetUserMfa: 'admin', // Admin only; the Lambda also refuses a reset of the caller's own account
  claimNativeUsername: 'signed-in',
  importProviderAvatar: 'signed-in',
  abandonFederatedSignup: 'signed-in',
  beginConnectProvider: 'signed-in',
  linkAdditionalProvider: 'signed-in',
  softDeleteComment: 'signed-in', // the Lambda itself only lets the author, a moderator or an admin through
  lookupAddress: 'signed-in', // read only: shows the street and city of a postcode + house number while typing
  addLocation: 'signed-in', // the Lambda only lets the store's owner, a Moderator or an Admin through (anyone else suggests via suggestEdit)
  removeLocation: 'signed-in', // the Lambda only lets the store's owner, a Moderator or an Admin through
  removeStoreLocations: 'signed-in', // the Lambda only lets the store's owner, a Moderator or an Admin through
  reportTarget: 'signed-in',
  suggestEdit: 'signed-in',
  decideReport: 'signed-in', // the Lambda only lets the store's owner, a Moderator or an Admin through
  decideSuggestion: 'signed-in', // the Lambda only lets the store's owner, a Moderator or an Admin through
  reopenStore: 'signed-in', // the Lambda only lets the store's owner, a Moderator or an Admin through
  unpublishStore: 'signed-in', // the Lambda: the owner (no reason) or a Moderator / Admin (a reason is required)
  unpublishTip: 'signed-in', // the Lambda: the author (no reason) or a Moderator / Admin (a reason is required)
  dismissFeedback: 'signed-in', // the Lambda only lets the author clear their own report or suggestion
  targetFeedback: 'signed-in', // the Lambda only lets the target's owner, a Moderator or an Admin read it
  reviewQueue: 'moderator+',
  adminMetrics: 'moderator+', // dashboard; the Lambda only reads aggregates
  storageMetrics: 'admin',
  recordItemView: 'public', // anonymous page-view counter; the Lambda skips staff and unpublished items and only bumps a daily counter
  retakeStoreScreenshot: 'moderator+',
  removeStoreScreenshot: 'moderator+',
  allowStoreScreenshot: 'moderator+',
  removeFeaturedCosplay: 'moderator+',
  setUserGroup: 'admin',
}
const WHO_MAY: Record<Audience, Caller['kind'][]> = {
  public: ['guest', 'user', 'moderator', 'admin'],
  'signed-in': ['user', 'moderator', 'admin'],
  'moderator+': ['moderator', 'admin'],
  admin: ['admin'],
}

const schema = readSchemaAuth()
const CALLERS: (keyof Access)[] = ['guest', 'user', 'owner', 'moderator', 'admin']

describe('backend authorization (amplify/data/resource.ts + amplify/modules/<module>/data.ts)', () => {
  describe('coverage guards: nothing slips in unreviewed', () => {
    it('every module data fragment is spread into the composer (a fragment left out would never be deployed)', () => {
      const composer = readFileSync(SCHEMA_COMPOSER, 'utf8')
      for (const file of schemaFragmentFiles()) {
        const exported = [...readFileSync(file, 'utf8').matchAll(/^export const (\w+) = \{/gm)].map((m) => m[1])
        expect(exported.length, `${file} must export its fragment as \`export const xData = {\``).toBe(1)
        expect(composer, `${basename(dirname(file))}: ...${exported[0]} missing in amplify/data/resource.ts`).toContain(`...${exported[0]},`)
      }
    })

    it('a model or operation is defined in ONE fragment only', () => {
      const seen = new Map<string, string>()
      for (const file of schemaFragmentFiles()) {
        const names = [...readFileSync(file, 'utf8').matchAll(/^ {2}(\w+): a\./gm)].map((m) => m[1]!)
        for (const name of names) {
          expect(seen.get(name), `${name} is defined in both ${seen.get(name)} and ${basename(dirname(file))}`).toBeUndefined()
          seen.set(name, basename(dirname(file)))
        }
      }
    })

    it('every model in the schema has an entry in the policy table above', () => {
      const models = [...schema.values()].filter((e) => e.kind === 'model').map((e) => e.name).sort()
      expect(models, 'new model: add it to MODELS in this file so its access is reviewed').toEqual(Object.keys(MODELS).sort())
    })

    it('every custom query/mutation has an entry in the operations table above', () => {
      const ops = [...schema.values()].filter((e) => e.kind === 'query' || e.kind === 'mutation').map((e) => e.name).sort()
      expect(ops, 'new query/mutation: add it to OPERATIONS in this file so its audience is reviewed').toEqual(Object.keys(OPERATIONS).sort())
    })

    it('every model and operation declares authorization rules (nothing is left to the default)', () => {
      for (const entry of schema.values()) {
        if (entry.kind === 'other') continue
        expect(entry.rules.length, `${entry.name} has no .authorization(...)`).toBeGreaterThan(0)
      }
    })
  })

  describe('no anonymous writes', () => {
    it('the public API key / guest can only ever READ models, never create, update or delete', () => {
      for (const entry of schema.values()) {
        if (entry.kind !== 'model') continue
        for (const op of ALL_OPS.filter((o) => o !== 'read')) {
          expect(allows(entry.rules, 'guest', op), `${entry.name}: guests can ${op}`).toBe(false)
        }
      }
    })

    it('no custom MUTATION is callable by guests', () => {
      for (const entry of schema.values()) {
        if (entry.kind !== 'mutation' || entry.name === 'recordItemView') continue
        expect(allows(entry.rules, 'guest', 'create'), `${entry.name} is callable without signing in`).toBe(false)
      }
    })
  })

  describe('comment deletion cannot be faked or skipped', () => {
    // The parser above reads model-level rules only, so the field-level ones are checked on the source text.
    const source = readSchemaSource()
    const commentModel = source.slice(source.indexOf('Comment: a.model('), source.indexOf('}).disableOperations([\'delete\'])', source.indexOf('Comment: a.model(')))

    it('`deleted`, `owner` and `editedByModeratorAt` are read-only fields: only the Lambdas can write them', () => {
      for (const field of ['deleted: a.boolean()', 'owner: a.string()', 'editedByModeratorAt: a.datetime()']) {
        const start = commentModel.indexOf(field)
        expect(start, `${field} not found on Comment`).toBeGreaterThan(-1)
        const block = commentModel.slice(start, commentModel.indexOf(']),', start))
        expect(block, `${field} needs field-level .authorization(...)`).toContain('.authorization(')
        expect(block, `${field} must stay read-only for clients`).not.toMatch(/'(create|update|delete)'/)
        expect(block, `${field} must not grant write through a broad rule`).not.toMatch(/allow\.(owner|group)/)
      }
    })

    it('the audit trail of a comment delete is not client-writable: AuditLog has no create rule for users', () => {
      const audit = schema.get('AuditLog')!
      for (const caller of ['guest', 'user', 'moderator'] as const) {
        expect(allows(audit.rules, caller, 'create'), `${caller} can write AuditLog rows directly`).toBe(false)
      }
    })

    it('no client can create, update or delete an AuditLog row, and there is no client audit mutation', () => {
      const audit = schema.get('AuditLog')!
      for (const caller of ['guest', 'user', 'owner', 'moderator', 'admin'] as const) {
        for (const action of ['create', 'update', 'delete'] as const) {
          expect(allows(audit.rules, caller, action), `${caller} can ${action} AuditLog rows`).toBe(false)
        }
      }
      expect(readSchemaSource()).not.toMatch(/logAuditEvent/)
    })
  })

  describe('a store can be created with an explicit id by its owner', () => {
    const source = readSchemaSource()
    const storeModel = source.slice(source.indexOf('Store: a.model('), source.indexOf('}).', source.indexOf('Store: a.model(')))

    // Publishing a new store creates the live row with the DRAFT's id. Once any field of a model has its own
    // `.authorization(...)`, the generated create resolver only allows the named fields: `id` is not one of them, so a
    // plain owner gets "Unauthorized on [id]" (moderators and admins pass). Keep every Store field on the model's rules.
    it('no Store field has field-level authorization', () => {
      expect(storeModel).toContain('name: a.string()')
      expect(storeModel).not.toContain('.authorization(')
    })
  })

  describe('per-model access (guest / signed-in user / owner / moderator / admin)', () => {
    for (const [model, expected] of Object.entries(MODELS)) {
      const entry = schema.get(model)
      for (const caller of CALLERS) {
        for (const op of ALL_OPS) {
          const should = expected[caller].includes(op)
          const known = expected.known?.[caller]
          const label = `${model}: ${caller} ${should ? 'CAN' : 'cannot'} ${op}`
          const run = () => {
            const kind = caller === 'owner' ? 'user' : caller
            const rules = (entry?.rules ?? []).filter(() => true)
            const disabled = entry?.disabledOps.includes(op) ?? false
            const actual = !disabled && allows(rules, kind, op, {owner: caller === 'owner'})
            expect(actual).toBe(should)
          }
          // A known deviation only wraps the cells it actually concerns (the ones that fail today).
          const deviates = Boolean(known) && (() => {
            try { run(); return false } catch { return true }
          })()
          if (deviates) it.fails(`${label}  [KNOWN DEVIATION: ${known}]`, run)
          else it(label, run)
        }
      }
    }
  })

  // Content that was NEVER published lives in the generic Draft model, which has no public read (brainstorms/2026-12-01-generic-draft-system.md).
  describe('unpublished content is private on the API (generic Draft model)', () => {
    const draft = schema.get('Draft')

    it('the Draft model exists', () => {
      expect(draft, 'Draft model missing from the data schema (amplify/modules/generic/data.ts)').toBeDefined()
    })

    for (const op of ALL_OPS) {
      it(`a guest cannot ${op} a Draft (so a never-published tip, store or news item is invisible to the API key)`, () => {
        expect(allows(draft?.rules ?? [], 'guest', op)).toBe(false)
      })
    }

    it('only the author, moderators and admins can read a Draft', () => {
      const rules = draft?.rules ?? []
      expect(allows(rules, 'user', 'read', {owner: true})).toBe(true)
      expect(allows(rules, 'user', 'read', {owner: false})).toBe(false)
      expect(allows(rules, 'moderator', 'read')).toBe(true)
      expect(allows(rules, 'admin', 'read')).toBe(true)
    })

    // KNOWN, ACCEPTED GAP: taking a once-published item offline ("Terug naar concept zetten") sets published=false on
    // the live row, which stays API-readable. The content was public before; only the app hides it.
    it.todo('an item unpublished after having been published is still readable through the API (accepted gap)')
  })

  describe('custom queries and mutations', () => {
    for (const [name, audience] of Object.entries(OPERATIONS)) {
      for (const caller of ['guest', 'user', 'moderator', 'admin'] as const) {
        const should = WHO_MAY[audience].includes(caller)
        it(`${name} (${audience}): ${caller} ${should ? 'CAN' : 'cannot'} call it`, () => {
          expect(allows(schema.get(name)?.rules ?? [], caller, 'create')).toBe(should)
        })
      }
    }
  })
})
