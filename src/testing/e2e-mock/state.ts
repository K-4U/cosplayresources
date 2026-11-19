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
  lastSeen?: string
  passwordSetAt?: string
  identities?: JsonRecord[]
}

export interface MockAuthState {
  currentUserId: string | null
  usersById: Record<string, MockAuthUser>
  pendingAutoSignInUserId: string | null
  pendingSignInChallengeUserId: string | null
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
    // Set to make the `findLinkCandidate` query mock report an existing account the signed-in
    // federated user must verify against -- see useAccountLinking.ts / LinkAccountPrompt.vue.
    linkCandidate: {maskedUsername: string; hasPassword: boolean; linkedProviders: string[]} | null
  }
  counters: {
    id: number
    token: number
  }
}

const now = () => new Date().toISOString()
const MOCK_CURRENT_USER_STORAGE_KEY = 'e2e-mock-current-user-id'

const createInitialState = (): MockRuntimeState => {
  const adminUserId = 'mock-user-admin'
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
    [editorUserId]: {
      userId: editorUserId,
      username: 'cosplayer',
      email: 'cosplayer@example.com',
      password: 'Password123!',
      confirmed: true,
      groups: [],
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
      groups: [],
      pronouns: 'he/him',
      passwordSetAt: now(),
      lastSeen: now(),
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

  return {
    auth: {
      currentUserId: persistedCurrentUserId && usersById[persistedCurrentUserId] ? persistedCurrentUserId : null,
      pendingAutoSignInUserId: null,
      pendingSignInChallengeUserId: null,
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
            createdAt: now(),
            updatedAt: now(),
          },
        ],
        UserSettings: [
          {
            userId: adminUserId,
            language: 'en',
            navLayout: 'rail',
            hasSeenPreferencesHint: true,
            owner: adminUserId,
            createdAt: now(),
            updatedAt: now(),
          },
          {
            userId: editorUserId,
            language: 'en',
            navLayout: 'topnav',
            hasSeenPreferencesHint: true,
            owner: editorUserId,
            createdAt: now(),
            updatedAt: now(),
          },
          {
            userId: otherUserId,
            language: 'en',
            navLayout: 'rail',
            hasSeenPreferencesHint: true,
            owner: otherUserId,
            createdAt: now(),
            updatedAt: now(),
          },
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
            url: 'https://example.com/foam-depot',
            description: 'Foam and thermoplastics',
            tagIds: ['st-fabric'],
            owner: adminUserId,
            createdAt: now(),
            updatedAt: now(),
          },
        ],
        Tip: [
          {
            id: 'tip-1',
            title: 'Prime EVA foam before painting',
            content: 'Use flexible primer in thin coats.',
            published: true,
            tagIds: ['tt-paint'],
            requiredMaterials: ['EVA foam', 'Flexible primer'],
            owner: adminUserId,
            createdAt: now(),
            updatedAt: now(),
          },
        ],
        NewsItem: [
          {
            id: 'news-1',
            title: 'Mock runtime enabled',
            summary: 'E2E tests can run without backend.',
            content: 'This is seeded mock content.',
            published: true,
            owner: adminUserId,
            createdAt: now(),
            updatedAt: now(),
          },
        ],
        Comment: [],
        Vote: [],
        TipFavourite: [],
        StoreFavourite: [],
        MaterialMapping: [
          {id: 'map-1', materialName: 'EVA foam', tagId: 'st-fabric', createdAt: now(), updatedAt: now()},
        ],
        AuditLog: [],
      },
    },
    flags: {
      forceSocialRedirectFailure: false,
      linkCandidate: null,
    },
    counters: {
      id: 1000,
      token: 1000,
    },
  }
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

declare global {
  interface Window {
    __E2E_MOCK__?: {
      reset: () => void
      getState: () => MockRuntimeState
      setFlags: (flags: Partial<MockRuntimeState['flags']>) => void
      setCurrentUser: (username: string | null) => void
    }
  }
}

if (typeof window !== 'undefined') {
  window.__E2E_MOCK__ = {
    reset: () => resetMockState(),
    getState: () => clone(runtimeState),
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
