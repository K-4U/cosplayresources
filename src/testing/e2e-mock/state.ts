import {demoRecords} from './locations'
import {demoNotifications} from './notifications'
import {demoFeedback} from './feedbackDemo'
import {demoNews} from './newsDemo'
import {mockInvites, type MockInvite, seedInvites} from './invites'
import {publicGroupsOf} from '@amplify/modules/users/auth/groups'

type Primitive = string | number | boolean | null

export type JsonValue = Primitive | JsonRecord | JsonValue[]

export interface JsonRecord {
  [key: string]: JsonValue | undefined
}

export interface MockAuthUser {
  userId: string
  username: string
  email: string
  password: string | null
  confirmed: boolean
  groups: string[]
  pronouns?: string
  locale?: string
  lastSeen?: string
  passwordSetAt?: string
  identities?: JsonRecord[]
  /** Two-step verification (TOTP) is on: the mock then asks for `MOCK_TOTP_CODE` after the password. */
  totpEnabled?: boolean
}

export interface MockAuthState {
  currentUserId: string | null
  usersById: Record<string, MockAuthUser>
  pendingAutoSignInUserId: string | null
  pendingSignInChallengeUserId: string | null
  pendingTotpUserId: string | null
  verificationCodesByUsername: Record<string, string>
  resetCodesByUsername: Record<string, string>
  oneTimeTokens: Record<string, string>
}

type ModelRecord = Record<string, JsonRecord[]>

export interface MockDataState {
  recordsByModel: ModelRecord
}

export interface MockRuntimeState {
  auth: MockAuthState
  data: MockDataState
  flags: {
    forceSocialRedirectFailure: boolean
    // Makes the `uploadData` mock reject, to exercise upload failure UI (featured photo form).
    forceUploadFailure: boolean
    // Makes the `removeFeaturedCosplay` mutation mock report failure (it then removes nothing).
    forceFeaturedRemoveFailure: boolean
    // Makes `FeaturedCosplay.get` and `.observeQuery` fail (admin list and edit page "could not load" states).
    forceFeaturedLoadFailure: boolean
    // Makes the `fetchUrlMetadata` query mock find nothing (empty result): the add-store "Website couldn't be reached" step.
    forceUrlMetadataFailure: boolean
    // Makes `AuditLog.list` return a GraphQL error (the audit log page must say it could not load, not "no entries").
    forceAuditLogLoadFailure: boolean
    // Makes the `addLocation` mutation mock answer LOOKUP_FAILED (the address lookup is down: the editor's "try again").
    forceAddressLookupFailure: boolean
    // Makes `reportTarget` and `suggestEdit` answer RATE_LIMITED with retryAfter 30 (the "too many reports" state).
    forceFeedbackRateLimit: boolean
    // Makes the `search` query mock answer RATE_LIMITED (the search page's "too many searches" state).
    forceSearchRateLimit: boolean
    // Makes the `search` query mock return a GraphQL error (the search page's "did not work" state and the gateway's toast).
    forceSearchFailure: boolean
    // Makes the `findLinkCandidate` query mock return a GraphQL error (complete-profile's "could not check" state).
    forceLinkCandidateFailure: boolean
    // Set to make the `findLinkCandidate` query mock report an existing account the signed-in
    // federated user must verify against -- see useAccountLinking.ts / LinkAccountPrompt.vue.
    linkCandidate: {maskedUsername: string; hasPassword: boolean; linkedProviders: string[]} | null
  }
  // The invite codes of the closed beta (not a model: a plain table behind the `invites` Lambda).
  invites: MockInvite[]
  // Every `uploadData` call of the mock (path, size, content type), for test assertions. `hasExif` says whether the
  // uploaded bytes still contain an EXIF block (only set for Blob data; text uploads such as SVG have none).
  uploads: Array<{path: string; size: number; contentType: string; hasExif?: boolean}>
  // The `feedback` per-user hourly send counter (`feedback#<userId>#<hour window>` -> sends this hour).
  feedbackSends: Record<string, number>
  counters: {
    id: number
    token: number
  }
}

// Test-only initial data: set `window.__E2E_MOCK_SEED__` with `page.addInitScript` before the app loads
// to replace whole models (e.g. `{recordsByModel: {FeaturedCosplay: [...]}}`) and/or add mock users.
export interface MockSeed {
  recordsByModel?: Record<string, JsonRecord[]>
}

const now = () => new Date().toISOString()
const MOCK_CURRENT_USER_STORAGE_KEY = 'e2e-mock-current-user-id'

const createInitialState = (): MockRuntimeState => {
  const adminUserId = 'mock-user-admin'
  const moderatorUserId = 'mock-user-moderator'
  const featuredMemberUserId = 'mock-user-featured-member'
  const editorUserId = 'mock-user-editor'
  const otherUserId = 'mock-user-other'
  // No password/passwordSetAt and no matching Profile record below -- the router guard treats
  // this the same as a brand-new federated (Google) signup and redirects it to /complete-profile.
  const shadowUserId = 'mock-user-shadow'
  const usersById: Record<string, MockAuthUser> = {
    [adminUserId]: {
      userId: adminUserId,
      username: 'admin',
      email: 'admin@example.com',
      password: 'Password123!',
      confirmed: true,
      groups: ['Admin'],
      pronouns: 'they/them',
      passwordSetAt: now(),
      lastSeen: now(),
    },
    [moderatorUserId]: {
      userId: moderatorUserId,
      username: 'moderator',
      email: 'moderator@example.com',
      password: 'Password123!',
      confirmed: true,
      groups: ['User', 'Moderator'],
      pronouns: 'she/they',
      passwordSetAt: now(),
      lastSeen: now(),
    },
    [editorUserId]: {
      userId: editorUserId,
      username: 'cosplayer',
      email: 'cosplayer@example.com',
      password: 'Password123!',
      confirmed: true,
      groups: ['User'],
      pronouns: 'she/her',
      passwordSetAt: now(),
      lastSeen: now(),
    },
    [otherUserId]: {
      userId: otherUserId,
      username: 'maker2',
      email: 'maker2@example.com',
      password: 'Password123!',
      confirmed: true,
      groups: ['User'],
      pronouns: 'he/him',
      passwordSetAt: now(),
      lastSeen: now(),
    },
    // A new Google user on Cognito's temporary account: needs an invite during the closed beta.
    'mock-user-google': {
      userId: 'mock-user-google',
      username: 'google_115629384756102938475',
      email: 'new.google@example.com',
      password: null,
      confirmed: true,
      groups: ['User'],
      identities: [{providerName: 'Google'}],
    },
    [shadowUserId]: {
      userId: shadowUserId,
      username: 'newgooglesignup',
      email: 'newgooglesignup@example.com',
      password: null,
      confirmed: true,
      groups: [],
      identities: [{providerName: 'Google'}],
    },
  }

  const persistedCurrentUserId = typeof window !== 'undefined'
    ? window.localStorage.getItem(MOCK_CURRENT_USER_STORAGE_KEY)
    : null

  const initial: MockRuntimeState = {
    auth: {
      currentUserId: persistedCurrentUserId && usersById[persistedCurrentUserId] ? persistedCurrentUserId : null,
      pendingAutoSignInUserId: null,
      pendingSignInChallengeUserId: null,
      pendingTotpUserId: null,
      verificationCodesByUsername: {},
      resetCodesByUsername: {},
      oneTimeTokens: {},
      usersById,
    },
    data: {
      recordsByModel: {
        Profile: [
          {
            userId: adminUserId,
            username: 'admin',
            nickname: 'Admin',
            pronouns: 'they/them',
            profilePic: 'profile-pics/mock-user-admin/default-avatar.svg',
            owner: adminUserId,
            publicGroups: publicGroupsOf(usersById[adminUserId].groups),
            createdAt: now(),
            updatedAt: now(),
          },
          {
            userId: moderatorUserId,
            username: 'moderator',
            nickname: 'Moderator',
            pronouns: 'she/they',
            profilePic: 'profile-pics/mock-user-moderator/default-avatar.svg',
            owner: moderatorUserId,
            publicGroups: publicGroupsOf(usersById[moderatorUserId].groups),
            createdAt: now(),
            updatedAt: now(),
          },
          {
            userId: editorUserId,
            username: 'cosplayer',
            nickname: 'Cosplayer',
            pronouns: 'she/her',
            profilePic: 'profile-pics/mock-user-editor/default-avatar.svg',
            owner: editorUserId,
            publicGroups: publicGroupsOf(usersById[editorUserId].groups),
            createdAt: now(),
            updatedAt: now(),
          },
          {
            userId: otherUserId,
            username: 'maker2',
            nickname: 'Maker Two',
            pronouns: 'he/him',
            profilePic: 'profile-pics/mock-user-other/default-avatar.svg',
            owner: otherUserId,
            publicGroups: publicGroupsOf(usersById[otherUserId].groups),
            createdAt: now(),
            updatedAt: now(),
          },
          // Member credited on a featured photo; has an Instagram handle on the profile (no auth user).
          {
            userId: featuredMemberUserId,
            username: 'sakura_cos',
            nickname: 'Sakura',
            profilePic: 'profile-pics/mock-user-featured-member/default-avatar.svg',
            socialLinks: JSON.stringify({instagram: 'sakura_cos'}),
            owner: featuredMemberUserId,
            createdAt: now(),
            updatedAt: now(),
          },
        ],
        ModuleSettings: [
          {userId: moderatorUserId, moduleKey: 'User', values: JSON.stringify({language: 'en',  hasSeenPreferencesHint: true}), owner: moderatorUserId, createdAt: now(), updatedAt: now()},
          {userId: adminUserId, moduleKey: 'User', values: JSON.stringify({language: 'en',  hasSeenPreferencesHint: true}), owner: adminUserId, createdAt: now(), updatedAt: now()},
          {userId: editorUserId, moduleKey: 'User', values: JSON.stringify({language: 'en',  hasSeenPreferencesHint: true}), owner: editorUserId, createdAt: now(), updatedAt: now()},
          {userId: otherUserId, moduleKey: 'User', values: JSON.stringify({language: 'en',  hasSeenPreferencesHint: true}), owner: otherUserId, createdAt: now(), updatedAt: now()},
        ],
        StoreTagCategory: [
          {id: 'stc-fabrics', name: 'Fabrics', slug: 'fabrics', sortOrder: 1, createdAt: now(), updatedAt: now()},
        ],
        StoreTag: [
          {id: 'st-fabric', name: 'Fabric', slug: 'fabric', color: '#b5502f', categoryId: 'stc-fabrics', createdAt: now(), updatedAt: now()},
        ],
        TipTagCategory: [
          {id: 'ttc-techniques', name: 'Techniques', slug: 'techniques', sortOrder: 1, createdAt: now(), updatedAt: now()},
        ],
        TipTag: [
          {id: 'tt-paint', name: 'Painting', slug: 'painting', color: '#5c6b3c', categoryId: 'ttc-techniques', createdAt: now(), updatedAt: now()},
        ],
        Store: [
          {
            id: 'store-1',
            name: 'Foam Depot',
            slug: 'foam-depot',
            url: 'https://example.com/foam-depot',
            description: 'Foam and thermoplastics',
            tagIds: ['st-fabric'],
            priceRange: 'budget',
            shippingTime: 'several_days',
            shipFrom: ['eu'],
            owner: adminUserId,
            published: true,
            createdAt: now(),
            updatedAt: now(),
          },
        ],
        Tip: [
          {
            id: 'tip-1',
            title: 'Prime EVA foam before painting',
            slug: 'prime-eva-foam-before-painting',
            content: 'Use flexible primer in thin coats.',
            published: true,
            tagIds: ['tt-paint'],
            requiredMaterials: ['EVA foam', 'Flexible primer'],
            skillLevel: 2,
            timeRequired: 'short',
            budgetImpact: 'cheap',
            readingMinutes: 1,
            owner: adminUserId,
            createdAt: now(),
            updatedAt: now(),
          },
        ],
        NewsItem: [
          {
            id: 'news-1',
            slug: 'mock-runtime-enabled',
            title: 'Mock runtime enabled',
            summary: 'E2E tests can run without backend.',
            content: 'This is seeded mock content.',
            published: true,
            owner: adminUserId,
            createdAt: now(),
            updatedAt: now(),
          },
        ],
        Draft: [],
        Location: [],
        Report: [],
        Suggestion: [],
        Notification: [],
        Comment: [],
        Vote: [],
        TipFavourite: [],
        StoreFavourite: [],
        MaterialMapping: [
          {id: 'map-1', materialName: 'EVA foam', tagId: 'st-fabric', createdAt: now(), updatedAt: now()},
        ],
        AuditLog: [],
        // Stable ids: see tests/e2e/helpers/featured.ts. Four ready + active entries (member with profile
        // Instagram, free text with handle + photographer + post link, plain-text name only, member
        // photographer without Instagram), one ready but switched off, one processing, one failed.
        FeaturedCosplay: [
          {
            id: 'featured-sakura',
            imageVersion: 'v1',
            imageWidth: 1600,
            imageHeight: 1200,
            altText: 'Sakura cosplaying Sailor Mercury on a bridge',
            character: 'Sailor Mercury',
            event: 'Comic Con',
            year: 2025,
            active: true,
            sortOrder: 0,
            cosplayer: {userId: featuredMemberUserId, name: 'Sakura'},
            createdAt: '2026-01-01T10:00:00.000Z',
            updatedAt: '2026-01-01T10:00:00.000Z',
          },
          {
            id: 'featured-kai',
            imageVersion: 'v1',
            imageWidth: 1600,
            imageHeight: 1200,
            altText: 'Kai Draven cosplaying Geralt in a forest',
            instagramPostUrl: 'https://www.instagram.com/p/AbC123/',
            character: 'Geralt',
            event: 'Dutch Comic Con',
            year: 2024,
            active: true,
            sortOrder: 1,
            cosplayer: {name: 'Kai Draven', instagram: 'kai.draven'},
            photographer: {name: 'Lena Lens', instagram: 'lena.lens'},
            createdAt: '2026-01-02T10:00:00.000Z',
            updatedAt: '2026-01-02T10:00:00.000Z',
          },
          {
            id: 'featured-mira',
            imageVersion: 'v1',
            imageWidth: 1600,
            imageHeight: 1200,
            altText: 'Mira Voss in a handmade armour set',
            event: 'FACTS',
            active: true,
            sortOrder: 2,
            cosplayer: {name: 'Mira Voss'},
            createdAt: '2026-01-03T10:00:00.000Z',
            updatedAt: '2026-01-03T10:00:00.000Z',
          },
          {
            id: 'featured-theo',
            imageVersion: 'v1',
            imageWidth: 1600,
            imageHeight: 1200,
            altText: 'Theo Brandt as a wizard holding a staff',
            character: 'Gandalf',
            year: 2023,
            active: true,
            sortOrder: 3,
            cosplayer: {name: 'Theo Brandt', instagram: 'theo_b'},
            photographer: {userId: otherUserId, name: 'Maker Two'},
            createdAt: '2026-01-04T10:00:00.000Z',
            updatedAt: '2026-01-04T10:00:00.000Z',
          },
          {
            id: 'featured-hidden',
            imageVersion: 'v1',
            imageWidth: 1600,
            imageHeight: 1200,
            altText: 'Nora Vale as a space pilot',
            character: 'Space Pilot',
            active: false,
            sortOrder: 4,
            cosplayer: {name: 'Nora Vale'},
            createdAt: '2026-01-05T10:00:00.000Z',
            updatedAt: '2026-01-05T10:00:00.000Z',
          },
          {
            id: 'featured-processing',
            pendingUpload: {version: 'v1', key: 'featured/originals/featured-processing/v1.jpg', state: 'processing', startedAt: now()},
            altText: 'Ivo Marsh as a knight',
            character: 'Knight',
            active: false,
            sortOrder: 5,
            cosplayer: {name: 'Ivo Marsh'},
            createdAt: '2026-01-06T10:00:00.000Z',
            updatedAt: '2026-01-06T10:00:00.000Z',
          },
          {
            id: 'featured-failed',
            pendingUpload: {version: 'v1', key: 'featured/originals/featured-failed/v1.jpg', state: 'failed', reason: 'tooSmall', startedAt: now()},
            altText: 'Pia Lund as a pirate',
            character: 'Pirate',
            active: false,
            sortOrder: 6,
            cosplayer: {name: 'Pia Lund'},
            createdAt: '2026-01-07T10:00:00.000Z',
            updatedAt: '2026-01-07T10:00:00.000Z',
          },
        ],
      },
    },
    flags: {
      forceSocialRedirectFailure: false,
      forceUploadFailure: false,
      forceFeaturedRemoveFailure: false,
      forceFeaturedLoadFailure: false,
      forceAuditLogLoadFailure: false,
      forceSearchRateLimit: false,
      forceSearchFailure: false,
      forceUrlMetadataFailure: false,
      forceAddressLookupFailure: false,
      forceFeedbackRateLimit: false,
      forceLinkCandidateFailure: false,
      linkCandidate: null,
    },
    invites: seedInvites(now()),
    uploads: [],
    feedbackSends: {},
    counters: {
      id: 1000,
      token: 1000,
    },
  }

  // Looking at the feature by hand (`VITE_E2E_MOCK_DEMO=true`, the `mock-preview` launch config): extra stores with
  // shops, suggestions and a report. Never in the test runs, which rely on `Foam Depot` being the only store.
  if (import.meta.env.VITE_E2E_MOCK_DEMO === 'true') {
    const demo = demoRecords({admin: adminUserId, moderator: moderatorUserId, cosplayer: editorUserId, maker: otherUserId}, now())
    for (const [modelName, records] of Object.entries(demo)) {
      initial.data.recordsByModel[modelName] = [...(initial.data.recordsByModel[modelName] ?? []), ...records]
    }
    const feedback = demoFeedback({admin: adminUserId, moderator: moderatorUserId, cosplayer: editorUserId, maker: otherUserId}, now())
    for (const [modelName, records] of Object.entries(feedback)) {
      initial.data.recordsByModel[modelName] = [...(initial.data.recordsByModel[modelName] ?? []), ...records]
    }
    // The seeded news item is dated "now" and would always be the newest: the demo news replaces it.
    const news = demoNews({admin: adminUserId, moderator: moderatorUserId}, now())
    initial.data.recordsByModel.NewsItem = news.NewsItem
    initial.data.recordsByModel.Comment = [...(initial.data.recordsByModel.Comment ?? []), ...news.Comment]
    initial.data.recordsByModel.Notification = demoNotifications({admin: adminUserId, moderator: moderatorUserId, cosplayer: editorUserId}, now())
  }

  // Test-only overrides (see MockSeed): replace whole models before the app starts.
  const seed = typeof window !== 'undefined' ? window.__E2E_MOCK_SEED__ : undefined
  for (const [modelName, records] of Object.entries(seed?.recordsByModel ?? {})) {
    initial.data.recordsByModel[modelName] = clone(records)
  }

  return initial
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

let runtimeState: MockRuntimeState = createInitialState()

const ensureOwner = (record: JsonRecord, fallbackUserId: string | null) => {
  if (!record.owner && fallbackUserId) {
    record.owner = fallbackUserId
  }
}

export const getMockState = () => runtimeState

export const resetMockState = () => {
  runtimeState = createInitialState()
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(MOCK_CURRENT_USER_STORAGE_KEY)
  }
}

export const nextMockId = (prefix = 'mock'): string => {
  runtimeState.counters.id += 1
  return `${prefix}-${runtimeState.counters.id}`
}

export const nextMockToken = (prefix = 'token'): string => {
  runtimeState.counters.token += 1
  return `${prefix}-${runtimeState.counters.token}`
}

export const seedModelRecord = (modelName: string, record: JsonRecord) => {
  const records = runtimeState.data.recordsByModel[modelName] ?? []
  const currentUserId = runtimeState.auth.currentUserId
  const copy = clone(record)
  ensureOwner(copy, currentUserId)
  records.push(copy)
  runtimeState.data.recordsByModel[modelName] = records
}

export const recordMockUpload = (upload: {path: string; size: number; contentType: string; hasExif?: boolean}) => {
  runtimeState.uploads.push(upload)
}

// Stand-in for the resize Lambda (it cannot run in the mock). Like the real one it writes the record
// directly: no observeQuery event is sent, the admin pages notice it by polling.
const findFeatured = (id: string) => {
  const entry = runtimeState.data.recordsByModel.FeaturedCosplay?.find((record) => record.id === id)
  if (!entry) throw new Error(`FeaturedCosplay ${id} not found`)
  return entry
}

const simulateFeaturedProcessed = (id: string, size: {width: number; height: number} = {width: 1600, height: 1200}) => {
  const entry = findFeatured(id)
  const pending = entry.pendingUpload as {version?: string} | null | undefined
  if (!pending?.version) throw new Error(`FeaturedCosplay ${id} has no pending upload`)
  entry.imageVersion = pending.version
  entry.imageWidth = size.width
  entry.imageHeight = size.height
  delete entry.pendingUpload
  entry.updatedAt = now()
}

const simulateFeaturedFailed = (id: string, reason: 'notAnImage' | 'tooSmall' | 'corrupt' | 'error' = 'error') => {
  const entry = findFeatured(id)
  const pending = entry.pendingUpload as JsonRecord | null | undefined
  if (!pending) throw new Error(`FeaturedCosplay ${id} has no pending upload`)
  entry.pendingUpload = {...pending, state: 'failed', reason}
  entry.updatedAt = now()
}

declare global {
  interface Window {
    __E2E_MOCK_SEED__?: MockSeed
    __E2E_MOCK__?: {
      reset: () => void
      getState: () => MockRuntimeState
      setFlags: (flags: Partial<MockRuntimeState['flags']>) => void
      setCurrentUser: (username: string | null) => void
      /** Runs one model call (`client.models.<model>.<op>`) as the current user, to prove what the schema rules refuse. Set by `data.ts`. */
      callModel?: (model: string, op: 'list' | 'get' | 'create' | 'update' | 'delete', input?: Record<string, unknown>) => Promise<{data: unknown; errors?: Array<{message: string}>}>
      /** Revokes an invite code as if an Admin did it elsewhere. */
      revokeInvite: (code: string) => void
      /** Promotes the pending upload of a featured entry to its live image (what the resize Lambda does). */
      simulateFeaturedProcessed: (id: string, size?: {width: number; height: number}) => void
      /** Marks the pending upload of a featured entry as failed (what the resize Lambda does for bad files). */
      simulateFeaturedFailed: (id: string, reason?: 'notAnImage' | 'tooSmall' | 'corrupt' | 'error') => void
    }
  }
}

if (typeof window !== 'undefined') {
  window.__E2E_MOCK__ = {
    reset: () => resetMockState(),
    getState: () => clone(runtimeState),
    simulateFeaturedProcessed,
    simulateFeaturedFailed,
    revokeInvite: (code) => { mockInvites(() => runtimeState.invites).revoke(code) },
    setFlags: (flags) => {
      runtimeState.flags = {
        ...runtimeState.flags,
        ...flags,
      }
    },
    setCurrentUser: (username) => {
      if (!username) {
        runtimeState.auth.currentUserId = null
        runtimeState.auth.pendingSignInChallengeUserId = null
      runtimeState.auth.pendingTotpUserId = null
        runtimeState.auth.pendingTotpUserId = null
        runtimeState.auth.pendingAutoSignInUserId = null
        window.localStorage.removeItem(MOCK_CURRENT_USER_STORAGE_KEY)
        return
      }

      const matched = Object.values(runtimeState.auth.usersById).find((user) => user.username === username)
      runtimeState.auth.currentUserId = matched?.userId ?? null
      runtimeState.auth.pendingSignInChallengeUserId = null
      runtimeState.auth.pendingAutoSignInUserId = null
      if (runtimeState.auth.currentUserId) {
        window.localStorage.setItem(MOCK_CURRENT_USER_STORAGE_KEY, runtimeState.auth.currentUserId)
      } else {
        window.localStorage.removeItem(MOCK_CURRENT_USER_STORAGE_KEY)
      }
    },
  }
}
