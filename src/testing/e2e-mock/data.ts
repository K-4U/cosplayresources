import {BETA} from '@amplify/modules/generic/shared/config'
import {parseFederatedUsername} from '@amplify/modules/users/auth/auth-providers'
import {mockInvites} from './invites'
import {__mockInternals, fetchAuthSession} from './auth'
import {getMockState, nextMockId} from './state'
import {runMockSearch} from './search'
import {addressRecord, describeAddress, geocodeMock, normalisePostcode} from './locations'
import {featuredRequests, milestoneRequest} from '@/modules/notifications/engagement'
import {COMMENT_PARENTS, commentNotificationRequests, type CommentParentField} from '@/modules/comments/notificationRequests'
import {mockMarkHandled, mockNotify, type MockNotifier} from './notifications'
import {createMockFeedback, MockRefusal} from './feedback'
import {createCommentAdapter} from './feedbackComment'
import {mockDashboard, mockStorage} from './metrics'
import {mayDo, mayReadAny, notAuthorized, type AuthOp} from './authRules'
import {softDelete as softDeleteRows} from './commentModeration'
import {createTipAdapter} from './feedbackTip'
import {SCREENSHOT_REMOVE_REASONS} from '@/modules/stores/storeOptions'
import {createTagAdminMock} from './tagAdmin'
import {isSelfAssignable, publicGroupsOf} from '@amplify/modules/users/auth/groups'
import {isStaffGroup, MFA_REQUIRED, mayHoldStaffRole, staffGroupsToRevoke} from '@amplify/modules/users/auth/mfa'

type GraphQLError = {message: string}

type GraphQLResult<T> = {
  data: T
  errors?: GraphQLError[]
}

type RecordValue = Record<string, any>
type ObserverPayload = {items: RecordValue[]; isSynced: boolean}
type ObserverHandler = (payload: ObserverPayload) => void

/** Models whose identifier is not `id`: one field, or several for a composite identifier. */
const identifierFieldsByModel: Record<string, string | readonly string[]> = {
  Profile: 'userId',
  ModuleSettings: ['userId', 'moduleKey'],
  Draft: ['entityType', 'entityId'],
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

const getIdentifierFields = (modelName: string): readonly string[] => {
  const fields = identifierFieldsByModel[modelName] ?? 'id'
  return typeof fields === 'string' ? [fields] : fields
}

const matchesIdentifier = (record: RecordValue, identifier: RecordValue | undefined, fields: readonly string[]) =>
  fields.every((field) => record[field] === identifier?.[field])

/**
 * Models the `feedback` Lambda writes: raw create / update / delete are disabled, and a row is readable by its author
 * and by staff only (the schema's auth rules). Everything else here goes through the mutation mocks.
 */
const FEEDBACK_MODELS = ['Report', 'Suggestion']
const readableRecords = (modelName: string, allRecords: RecordValue[]): RecordValue[] => {
  const caller = authCaller()
  const records = allRecords.filter((record) => mayDo(modelName, 'read', caller, record))
  if (!FEEDBACK_MODELS.includes(modelName)) return records
  const user = requireCurrentUser()
  if (!user) return []
  if (user.groups.some((group) => group === 'Admin' || group === 'Moderator')) return records
  return records.filter((record) => record.owner === user.userId)
}
/** The signed-in user as the schema rules see them (`null` = a guest, who uses the API key). */
const authCaller = () => {
  const user = requireCurrentUser()
  return user ? {userId: user.userId, groups: user.groups} : null
}
/** A call AppSync would refuse outright: the schema grants the caller no read on the model at all. */
const refusedRead = (modelName: string) => (mayReadAny(modelName, authCaller()) ? null : notAuthorized('read', modelName))
/** A write the schema rules refuse for this caller (and this row, for owner rules). */
const refusedByRules = (modelName: string, op: AuthOp, row?: RecordValue): GraphQLResult<null> | null =>
  mayDo(modelName, op, authCaller(), row) ? null : notAuthorized(op, modelName)
const refusedWrite = (modelName: string): GraphQLResult<null> | null =>
  FEEDBACK_MODELS.includes(modelName) ? {data: null, errors: [{message: `Unauthorized: ${modelName} can only be written by its mutations`}]} : null
const getModelRecords = (modelName: string): RecordValue[] => {
  const state = getMockState()
  if (!state.data.recordsByModel[modelName]) {
    state.data.recordsByModel[modelName] = []
  }
  return state.data.recordsByModel[modelName] as RecordValue[]
}

const applyFilter = (record: RecordValue, filter: RecordValue | undefined): boolean => {
  if (!filter) return true

  return Object.entries(filter).every(([field, condition]) => {
    if (field === 'and' && Array.isArray(condition)) {
      return condition.every((entry) => applyFilter(record, entry))
    }
    if (field === 'or' && Array.isArray(condition)) {
      return condition.some((entry) => applyFilter(record, entry))
    }

    const value = record[field]
    if (!condition || typeof condition !== 'object') {
      return value === condition
    }

    if ('attributeExists' in condition) return (value !== undefined && value !== null) === condition.attributeExists
    if ('eq' in condition) return value === condition.eq
    if ('ne' in condition) return value !== condition.ne
    if ('contains' in condition) {
      if (Array.isArray(value)) return value.includes(condition.contains)
      if (typeof value === 'string') return value.includes(String(condition.contains))
      return false
    }
    if ('beginsWith' in condition) {
      return typeof value === 'string' && value.startsWith(String(condition.beginsWith))
    }
    // Comparisons, as the generated filters do them (a missing value never satisfies one).
    if ('le' in condition) return value != null && value <= condition.le
    if ('lt' in condition) return value != null && value < condition.lt
    if ('ge' in condition) return value != null && value >= condition.ge
    if ('gt' in condition) return value != null && value > condition.gt

    return true
  })
}

const sortRecords = (records: RecordValue[], sortDirection: 'ASC' | 'DESC' | undefined): RecordValue[] => {
  if (!sortDirection) return records

  return [...records].sort((left, right) => {
    const leftValue = left.createdAt ? Date.parse(left.createdAt) : 0
    const rightValue = right.createdAt ? Date.parse(right.createdAt) : 0
    return sortDirection === 'ASC' ? leftValue - rightValue : rightValue - leftValue
  })
}

const paginate = (records: RecordValue[], limit?: number, nextToken?: string | null) => {
  const pageSize = typeof limit === 'number' && limit > 0 ? limit : records.length
  const start = nextToken ? Number.parseInt(nextToken, 10) || 0 : 0
  const end = start + pageSize
  const slice = records.slice(start, end)
  const token = end < records.length ? String(end) : null

  return {
    data: slice,
    nextToken: token,
  }
}

const observersByModel = new Map<string, Set<{filter?: RecordValue; callback: ObserverHandler}>>()

const notifyModelObservers = (modelName: string) => {
  const observers = observersByModel.get(modelName)
  if (!observers) return

  const source = readableRecords(modelName, getModelRecords(modelName))
  for (const observer of observers) {
    observer.callback({
      items: clone(source.filter((record) => applyFilter(record, observer.filter))),
      isSynced: true,
    })
  }
}

type RecordEvent = 'create' | 'update' | 'delete'
type RecordObserver = {filter?: RecordValue; callback: (record: RecordValue) => void}
const recordObserversByModel = new Map<string, Record<RecordEvent, Set<RecordObserver>>>()

/** Mirrors the `onCreate` / `onUpdate` subscriptions of the generated models. */
const notifyRecordObservers = (modelName: string, event: RecordEvent, record: RecordValue) => {
  for (const observer of recordObserversByModel.get(modelName)?.[event] ?? []) {
    if (applyFilter(record, observer.filter)) observer.callback(clone(record))
  }
}

const subscribeToRecords = (modelName: string, event: RecordEvent, options: {filter?: RecordValue} = {}) => ({
  subscribe(observer: {next?: (record: RecordValue) => void; error?: (error: unknown) => void}) {
    if (!recordObserversByModel.has(modelName)) {
      recordObserversByModel.set(modelName, {create: new Set(), update: new Set(), delete: new Set()})
    }
    const entry: RecordObserver = {filter: options.filter, callback: observer.next ?? (() => {})}
    recordObserversByModel.get(modelName)![event].add(entry)
    return {
      unsubscribe() {
        recordObserversByModel.get(modelName)?.[event].delete(entry)
      },
    }
  },
})

// The resolver function the audit module splices into every create and update of these models, and the `audit-stream`
// Lambda in miniature: a direct write is stamped with the signed-in user (`lastModifiedBy`, whatever the client sent) and
// leaves an AuditLog row whose actor is that stamp.
const STREAM_AUDITED = ['Store', 'Tip', 'NewsItem', 'FeaturedCosplay', 'Comment', 'Profile']
const AUDIT_SYSTEM_FIELDS = new Set([
  'id', 'createdAt', 'updatedAt', '__typename', 'owner', 'lastModifiedBy',
  'screenshotKey', 'screenshotFailedAt', 'faviconUrl', 'websiteDownAt', 'imageVersion', 'imageWidth', 'imageHeight', 'pendingUpload',
])
const AUDIT_LABEL_FIELDS = ['name', 'title', 'nickname', 'character', 'username']
const isEmptyAudit = (value: unknown) => value === undefined || value === null || value === ''
const auditSnapshot = (row: RecordValue) => JSON.stringify(Object.fromEntries(
  Object.entries(row).filter(([key, value]) => !AUDIT_SYSTEM_FIELDS.has(key) && !isEmptyAudit(value)),
))
const auditText = (value: unknown) => (isEmptyAudit(value) ? '' : typeof value === 'string' ? value : JSON.stringify(value))
const stampLastModifiedBy = (modelName: string, record: RecordValue) => {
  if (!STREAM_AUDITED.includes(modelName)) return
  const userId = getMockState().auth.currentUserId
  if (userId) record.lastModifiedBy = userId
  else delete record.lastModifiedBy
}
const auditStreamWrite = (modelName: string, before: RecordValue | undefined, after: RecordValue | undefined) => {
  const row = after ?? before
  if (!STREAM_AUDITED.includes(modelName) || !row) return
  const stamp = new Date().toISOString()
  const actorId = typeof row.lastModifiedBy === 'string' && after ? row.lastModifiedBy : after ? 'system' : 'unknown'
  const profile = getModelRecords('Profile').find((record) => record.userId === actorId)
  const label = AUDIT_LABEL_FIELDS.map((field) => row[field]).find((value) => typeof value === 'string' && value)
  const entry = (action: string, extra: RecordValue) => getModelRecords('AuditLog').push({
    id: nextMockId('auditlog'),
    actorId, actorName: actorId === 'system' || actorId === 'unknown' ? actorId : profile?.nickname ?? profile?.username ?? 'unknown',
    ...(row.owner && row.owner !== actorId ? {targetUserId: row.owner} : {}),
    entityType: modelName, entityId: row.id ?? row.userId, ...(label ? {entityLabel: label} : {}),
    action, ...extra, createdAt: stamp, updatedAt: stamp,
  })
  if (!before) entry('create', {newValue: auditSnapshot(row)})
  else if (!after) entry('delete', {oldValue: auditSnapshot(row)})
  else {
    const rest = [...new Set([...Object.keys(before), ...Object.keys(after)])]
      .filter((key) => !AUDIT_SYSTEM_FIELDS.has(key) && JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null))
    const take = (field: string) => rest.splice(rest.indexOf(field), 1)
    if (rest.includes('deletedAt') && isEmptyAudit(before.deletedAt)) {
      take('deletedAt')
      entry('soft_delete', {})
    }
    if (rest.includes('published') && Boolean(before.published) !== Boolean(after.published)) {
      take('published')
      entry(after.published ? 'publish' : 'unpublish', {field: 'published', oldValue: String(Boolean(before.published)), newValue: String(Boolean(after.published))})
    }
    if (rest.length === 1) entry('update', {field: rest[0], oldValue: auditText(before[rest[0]!]), newValue: auditText(after[rest[0]!])})
    else if (rest.length > 1) {
      entry('update', {
        oldValue: JSON.stringify(Object.fromEntries(rest.map((key) => [key, before[key] ?? null]))),
        newValue: JSON.stringify(Object.fromEntries(rest.map((key) => [key, after[key] ?? null]))),
      })
    }
  }
}

const createModelApi = (modelName: string) => {
  const identifierFields = getIdentifierFields(modelName)
  const identifierField = identifierFields[0]!

  const api = {
    async list(options: {filter?: RecordValue; limit?: number; nextToken?: string; sortDirection?: 'ASC' | 'DESC'} = {}) {
      if (modelName === 'FeaturedCosplay' && getMockState().flags.forceFeaturedLoadFailure) {
        return {data: [], nextToken: null, errors: [{message: 'Mock: forced FeaturedCosplay load failure'}]}
      }
      if (modelName === 'AuditLog' && getMockState().flags.forceAuditLogLoadFailure) {
        return {data: [], nextToken: null, errors: [{message: 'Mock: forced AuditLog load failure'}]}
      }
      const denied = refusedRead(modelName)
      if (denied) return {data: [], nextToken: null, errors: denied.errors}
      const source = readableRecords(modelName, getModelRecords(modelName))
      const filtered = source.filter((record) => applyFilter(record, options.filter))
      const sorted = sortRecords(filtered, options.sortDirection)
      const paged = paginate(sorted, options.limit, options.nextToken ?? null)
      return {
        data: clone(paged.data),
        nextToken: paged.nextToken,
      }
    },
    async get(identifier: RecordValue) {
      if (modelName === 'FeaturedCosplay' && getMockState().flags.forceFeaturedLoadFailure) {
        return {data: null, errors: [{message: 'Mock: forced FeaturedCosplay load failure'}]}
      }
      const denied = refusedRead(modelName)
      if (denied) return denied
      const source = readableRecords(modelName, getModelRecords(modelName))
      const found = source.find((record) => matchesIdentifier(record, identifier, identifierFields)) ?? null
      return {data: clone(found)}
    },
    async create(input: RecordValue): Promise<GraphQLResult<RecordValue | null>> {
      const refused = refusedWrite(modelName) ?? refusedByRules(modelName, 'create')
      if (refused) return refused
      const source = getModelRecords(modelName)
      const now = new Date().toISOString()
      const record = clone(input ?? {})
      const currentUserId = getMockState().auth.currentUserId

      if (identifierFields.length === 1 && !record[identifierField]) {
        record[identifierField] = identifierField === 'id' ? nextMockId(modelName.toLowerCase()) : currentUserId ?? nextMockId('user')
      }
      if (!record.owner && currentUserId) {
        record.owner = currentUserId
      }
      if (!record.createdAt) {
        record.createdAt = now
      }
      record.updatedAt = now
      stampLastModifiedBy(modelName, record)

      source.push(record)
      auditStreamWrite(modelName, undefined, record)
      notifyModelObservers(modelName)
      notifyRecordObservers(modelName, 'create', record)
      if (modelName === 'Comment') notifyNewComment(record)
      else notifyEngagement(modelName, record, undefined)
      return {data: clone(record)}
    },
    async update(input: RecordValue): Promise<GraphQLResult<RecordValue | null>> {
      const refused = refusedWrite(modelName)
      if (refused) return refused
      const source = getModelRecords(modelName)
      const idx = source.findIndex((record) => matchesIdentifier(record, input, identifierFields))
      if (idx === -1) {
        return {data: null, errors: [{message: `${modelName} not found`}]}
      }

      const before = source[idx]!
      const notAllowed = refusedByRules(modelName, 'update', before)
      if (notAllowed) return notAllowed
      source[idx] = {
        ...source[idx],
        ...clone(input),
        updatedAt: new Date().toISOString(),
      }
      stampLastModifiedBy(modelName, source[idx]!)
      auditStreamWrite(modelName, before, source[idx])
      notifyModelObservers(modelName)
      notifyRecordObservers(modelName, 'update', source[idx]!)
      notifyEngagement(modelName, source[idx]!, before)
      return {data: clone(source[idx])}
    },
    onCreate(options: {filter?: RecordValue} = {}) {
      return subscribeToRecords(modelName, 'create', options)
    },
    onUpdate(options: {filter?: RecordValue} = {}) {
      return subscribeToRecords(modelName, 'update', options)
    },
    onDelete(options: {filter?: RecordValue} = {}) {
      return subscribeToRecords(modelName, 'delete', options)
    },
    async delete(identifier: RecordValue): Promise<GraphQLResult<RecordValue | null>> {
      const refused = refusedWrite(modelName)
      if (refused) return refused
      const source = getModelRecords(modelName)
      const idx = source.findIndex((record) => matchesIdentifier(record, identifier, identifierFields))
      if (idx === -1) {
        return {data: null}
      }

      const notAllowed = refusedByRules(modelName, 'delete', source[idx])
      if (notAllowed) return notAllowed
      const [removed] = source.splice(idx, 1)
      auditStreamWrite(modelName, removed, undefined)
      notifyModelObservers(modelName)
      notifyRecordObservers(modelName, 'delete', removed!)
      return {data: clone(removed)}
    },
    observeQuery(options: {filter?: RecordValue} = {}) {
      return {
        subscribe(observer: {next?: ObserverHandler; error?: (error: unknown) => void} | ObserverHandler) {
          if (modelName === 'FeaturedCosplay' && getMockState().flags.forceFeaturedLoadFailure) {
            if (typeof observer !== 'function') observer.error?.(new Error('Mock: forced FeaturedCosplay load failure'))
            return {unsubscribe() {}}
          }
          const callback: ObserverHandler = typeof observer === 'function'
            ? observer
            : observer.next ?? (() => {
            })

          if (!observersByModel.has(modelName)) {
            observersByModel.set(modelName, new Set())
          }

          const entry = {filter: options.filter, callback}
          observersByModel.get(modelName)!.add(entry)

          callback({
            items: clone(readableRecords(modelName, getModelRecords(modelName)).filter((record) => applyFilter(record, options.filter))),
            isSynced: true,
          })

          return {
            unsubscribe() {
              observersByModel.get(modelName)?.delete(entry)
            },
          }
        },
      }
    },
  }

  // Secondary-index queries of the generated models (`listAuditLogByEntityId({entityId}, {filter, nextToken})`):
  // the mock answers them with a plain list filtered on the index key.
  return new Proxy(api, {
    get(target, prop, receiver) {
      const index = typeof prop === 'string' && !(prop in target) ? /^list\w+By(\w+)$/.exec(prop) : null
      if (!index) return Reflect.get(target, prop, receiver)
      const field = index[1]!.charAt(0).toLowerCase() + index[1]!.slice(1)
      return (key: RecordValue, options: {filter?: RecordValue; limit?: number; nextToken?: string} = {}) =>
        target.list({...options, filter: {and: [{[field]: {eq: key[field]}}, ...(options.filter ? [options.filter] : [])]}})
    },
  }) as typeof api & Record<string, (key: RecordValue, options?: {filter?: RecordValue; limit?: number; nextToken?: string}) => ReturnType<typeof api.list>>
}

const checkAvailability = (input: {username?: string; email?: string}) => {
  const state = getMockState()
  const profiles = getModelRecords('Profile')
  const username = input.username?.trim().toLowerCase()
  const email = input.email?.trim().toLowerCase()

  const usernameTaken = Boolean(username && (
    Object.values(state.auth.usersById).some((user) => user.username.toLowerCase() === username)
    || profiles.some((profile) => String(profile.username ?? '').toLowerCase() === username)
  ))
  const emailTaken = Boolean(email && Object.values(state.auth.usersById).some((user) => user.email.toLowerCase() === email))

  return {
    usernameAvailable: username ? !usernameTaken : true,
    emailAvailable: email ? !emailTaken : true,
  }
}

const invites = mockInvites(() => getMockState().invites)

const requireCurrentUser = () => {
  const userId = getMockState().auth.currentUserId
  if (!userId) {
    return null
  }
  return getMockState().auth.usersById[userId] ?? null
}

// --- shop addresses (the `store-locations` Lambda) ------------------------------------------------------------
// Same permission rules and results as the Lambda: only the store's owner (or a Moderator/Admin) adds an address, live at
// once; anyone else suggests a missing shop through the generic feedback (`suggestEdit`, field `locations`). Refusals the
// user can fix come back in `error`, not as a GraphQL error.
type LocationResult = {id?: string | null; error?: string | null; retryAfter?: number | null}

const isStaff = (user: {groups: string[]}) => user.groups.some((group) => group === 'Admin' || group === 'Moderator')

/** The live store's owner, or the owner of the store's draft when it was never published. */
const ownsStore = (storeId: string, userId: string) => {
  const live = getModelRecords('Store').find((record) => record.id === storeId)
  if (live) return live.owner === userId
  return getModelRecords('Draft').some((record) => record.entityType === 'Store' && record.entityId === storeId && record.owner === userId)
}

const sameAddress = (a: RecordValue, b: RecordValue) =>
  a.storeId === b.storeId && a.postcode === b.postcode && a.houseNumber === b.houseNumber
  && (a.houseLetter ?? '') === (b.houseLetter ?? '') && (a.houseNumberAddition ?? '') === (b.houseNumberAddition ?? '')

const removeRecords = (modelName: string, predicate: (record: RecordValue) => boolean) => {
  const source = getModelRecords(modelName)
  for (let index = source.length - 1; index >= 0; index -= 1) if (predicate(source[index]!)) source.splice(index, 1)
  notifyModelObservers(modelName)
}

const auditLocation = (user: {userId: string; username: string}, storeId: string, action: string, location: RecordValue, reason?: string | null) => {
  const stamp = new Date().toISOString()
  const store = getModelRecords('Store').find((record) => record.id === storeId)
  getModelRecords('AuditLog').push({
    id: nextMockId('auditlog'), actorId: user.userId, actorName: user.username, entityType: 'Store', entityId: storeId,
    ...(store?.name ? {entityLabel: store.name} : {}), action, field: 'location',
    newValue: describeAddress(location),
    ...(reason ? {reason} : {}), createdAt: stamp, updatedAt: stamp,
  })
}

// --- notifications (the `notifications` Lambda behind `notify()`) --------------------------------------------------------
// Same rules in memory and at once; the rows go through the model API so the browser's subscriptions fire.
const notifier: MockNotifier = {
  create(row) {
    const record = {...row, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()}
    getModelRecords('Notification').push(record)
    notifyModelObservers('Notification')
    notifyRecordObservers('Notification', 'create', record)
    return record
  },
  update(id, fields) {
    const record = getModelRecords('Notification').find((row) => row.id === id)
    if (!record) return
    Object.assign(record, fields, {updatedAt: new Date().toISOString()})
    notifyModelObservers('Notification')
    notifyRecordObservers('Notification', 'update', record)
  },
  rows: () => getModelRecords('Notification'),
  settingsOf(userId) {
    const row = getModelRecords('ModuleSettings').find((record) => record.userId === userId && record.moduleKey === 'Notification')
    if (!row?.values) return undefined
    return typeof row.values === 'string' ? JSON.parse(row.values) : row.values
  },
}
const notifyStore = (request: Parameters<typeof mockNotify>[1]) => mockNotify(notifier, request)
/** The comment-notifier Lambda: the Comment table stream, then the same rule (`commentNotificationRequests`). */
function notifyNewComment(comment: RecordValue) {
  const parentField = (Object.keys(COMMENT_PARENTS) as CommentParentField[]).find((field) => typeof comment[field] === 'string' && comment[field])
  if (!parentField || typeof comment.owner !== 'string' || comment.deleted === true) return
  const parentId = String(comment[parentField])
  const parentModel = {storeId: 'Store', tipId: 'Tip', newsItemId: 'NewsItem'}[parentField]
  const ownerOf = (model: string, id: string) => {
    const owner = getModelRecords(model).find((record) => record.id === id)?.owner
    return typeof owner === 'string' && owner ? owner : undefined
  }
  const repliedTo = typeof comment.parentCommentId === 'string' && comment.parentCommentId ? comment.parentCommentId : undefined
  for (const request of commentNotificationRequests({
    id: String(comment.id),
    author: comment.owner,
    parentField,
    parentId,
    contentOwner: ownerOf(parentModel, parentId),
    repliedToOwner: repliedTo ? ownerOf('Comment', repliedTo) : undefined,
    repliedToId: repliedTo,
  })) notifyStore(request)
}

/**
 * The engagement-notifier Lambda (Vote, TipFavourite, StoreFavourite and FeaturedCosplay streams), same rules
 * (`engagement.ts`): upvote and favourite milestones for the owner, "featured" for the credited members.
 */
function notifyEngagement(model: string, record: RecordValue, before: RecordValue | undefined) {
  const ownerOf = (parentModel: string, id: unknown) => {
    const owner = getModelRecords(parentModel).find((row) => row.id === id)?.owner
    return typeof owner === 'string' && owner ? owner : undefined
  }
  const actor = typeof record.owner === 'string' ? record.owner : undefined
  const send = (signal: 'upvote' | 'favourite', parent: 'tip' | 'store', parentId: unknown, count: number) => {
    const request = milestoneRequest({signal, parent, parentId: String(parentId), owner: ownerOf(parent === 'tip' ? 'Tip' : 'Store', parentId), count, actor})
    if (request) notifyStore(request)
  }
  if (model === 'Vote') {
    if (record.value !== 1 || before?.value === 1) return
    for (const [field, parent] of [['tipId', 'tip'], ['storeId', 'store']] as const) {
      if (typeof record[field] !== 'string' || !record[field]) continue
      send('upvote', parent, record[field], getModelRecords('Vote').filter((vote) => vote[field] === record[field] && vote.value === 1).length)
    }
  } else if (model === 'TipFavourite' && before === undefined) {
    send('favourite', 'tip', record.tipId, getModelRecords('TipFavourite').filter((row) => row.tipId === record.tipId).length)
  } else if (model === 'StoreFavourite' && before === undefined) {
    send('favourite', 'store', record.storeId, getModelRecords('StoreFavourite').filter((row) => row.storeId === record.storeId).length)
  } else if (model === 'FeaturedCosplay' && record.active === true && before?.active !== true) {
    const credit = (value: unknown) => {
      const userId = (value as {userId?: unknown} | null | undefined)?.userId
      return typeof userId === 'string' && userId ? userId : undefined
    }
    for (const request of featuredRequests({entryId: String(record.id), cosplayerId: credit(record.cosplayer), photographerId: credit(record.photographer)})) notifyStore(request)
  }
}
const handledBy = (module: string, target: {kind: string; id: string}, user: {userId: string; username: string}) =>
  mockMarkHandled(notifier, {module, target, by: {name: user.username}})

// --- reports and suggested edits (the `feedback` Lambda) -------------------------------------------------------------------
// `createMockFeedback` (feedback.ts) is the mirror of the Lambda's pure core; this is the wiring to the mock.
const feedback = createMockFeedback({
  caller: () => {
    const user = requireCurrentUser()
    return user ? {userId: user.userId, username: user.username, groups: user.groups} : null
  },
  records: getModelRecords,
  changed(model, event, record) {
    notifyModelObservers(model)
    notifyRecordObservers(model, event, record)
  },
  notify: (request) => notifyStore(request as unknown as Parameters<typeof notifyStore>[0]),
  markHandled: (module, target, by) => handledBy(module, target, by),
  newId: nextMockId,
  now: () => new Date(),
  get sends() {
    return getMockState().feedbackSends
  },
  forceRateLimit: () => getMockState().flags.forceFeedbackRateLimit,
  forceAddressLookupFailure: () => getMockState().flags.forceAddressLookupFailure,
}, {adapters: [createTipAdapter, createCommentAdapter]})
/** A refused caller (the Lambda's `ForbiddenError`, a bad id) is a GraphQL error; everything else answers in `data`. */
function answerFeedback<T>(run: () => T): GraphQLResult<T | null> {
  try {
    return {data: run()}
  } catch (error) {
    if (error instanceof MockRefusal) return {data: null, errors: [{message: error.message}]}
    throw error
  }
}

/** The `public<Model>(s)` queries (amplify/modules/generic/publicRead): published rows, plus the caller's own, plus everything for staff. */
const visibleToCaller = (record: RecordValue, model: string) => {
  const user = requireCurrentUser()
  if (record.deletedAt) return false
  // News is Admin-only for staff: a Moderator reads it like any member.
  if (user && (model === 'NewsItem' ? user.groups.includes('Admin') : isStaff(user))) return true
  return record.published === true || (!!user && record.owner === user.userId)
}
/** `lastModifiedBy` (the last writer's id) goes to nobody, as in the resolvers: only Lambdas read it, in the table. */
const withoutWriter = (record: RecordValue) => {
  const {lastModifiedBy: _writer, ...rest} = record
  return rest
}
const publicReadQueries = Object.fromEntries(['Store', 'Tip', 'NewsItem'].flatMap((model) => [
  [`public${model}s`, async ({filter, limit, nextToken}: {filter?: string; limit?: number; nextToken?: string}) => {
    const rows = getModelRecords(model).filter((record) => visibleToCaller(record, model) && applyFilter(record, filter ? JSON.parse(filter) : undefined))
    const page = paginate(rows, limit, nextToken)
    return {data: JSON.stringify({items: clone(page.data.map(withoutWriter)), nextToken: page.nextToken})}
  }],
  [`public${model}`, async ({id}: {id: string}) => {
    const record = getModelRecords(model).find((record) => record.id === id && visibleToCaller(record, model))
    return {data: record ? JSON.stringify(clone(withoutWriter(record))) : null}
  }],
  [`public${model}BySlug`, async ({slug, claim}: {slug: string; claim?: boolean}) => {
    const record = getModelRecords(model).find((record) => record.slug === slug && (claim || visibleToCaller(record, model)))
    return {data: record ? JSON.stringify(clone(claim ? {id: record.id} : withoutWriter(record))) : null}
  }],
]))

const tagAdmin = createTagAdminMock(getModelRecords, () => !!requireCurrentUser()?.groups.includes('Admin'), (model) => notifyModelObservers(model))

const defaultQueries = {
  ...publicReadQueries,
  ...tagAdmin.queries,
  // Site metrics (the `metrics` Lambda): fixed figures, JSON strings like `a.json()`. Staff only; the storage page is Admin only.
  async adminMetrics(): Promise<GraphQLResult<string | null>> {
    const groups = requireCurrentUser()?.groups ?? []
    if (!groups.includes('Admin') && !groups.includes('Moderator')) return {data: null, errors: [{message: 'Unauthorized'}]}
    return {data: JSON.stringify(mockDashboard())}
  },
  async storageMetrics(): Promise<GraphQLResult<string | null>> {
    if (!requireCurrentUser()?.groups.includes('Admin')) return {data: null, errors: [{message: 'Unauthorized'}]}
    return {data: JSON.stringify(mockStorage())}
  },
  async targetFeedback(input: {targetModule: string; targetId: string}): Promise<GraphQLResult<RecordValue[] | null>> {
    return answerFeedback(() => clone(feedback.targetFeedback(input)) as RecordValue[])
  },
  async reviewQueue(input: {targetModule: string}): Promise<GraphQLResult<RecordValue[] | null>> {
    return answerFeedback(() => clone(feedback.reviewQueue(input)) as RecordValue[])
  },
  // The address behind a postcode + house number: the preview in the shop form (the Lambda reads PDOK, writes nothing).
  async lookupAddress(input: {postcode: string; houseNumber: number; addition?: string | null}): Promise<GraphQLResult<RecordValue | null>> {
    if (!requireCurrentUser()) return {data: null, errors: [{message: 'Unauthorized'}]}
    if (getMockState().flags.forceAddressLookupFailure) return {data: {error: 'LOOKUP_FAILED'}}
    const postcode = normalisePostcode(input.postcode)
    const houseNumber = Number(input.houseNumber)
    if (!postcode) return {data: {error: 'INVALID_POSTCODE'}}
    if (!Number.isInteger(houseNumber) || houseNumber < 1 || houseNumber > 99999) return {data: {error: 'INVALID_HOUSE_NUMBER'}}
    const address = geocodeMock(postcode, houseNumber, input.addition)
    if (!address) return {data: {error: 'ADDRESS_NOT_FOUND'}}
    return {data: {postcode: address.postcode, houseNumber: address.houseNumber, houseLetter: address.houseLetter, houseNumberAddition: address.houseNumberAddition, street: address.street, city: address.city}}
  },
  async checkInvite(input: {code: string}): Promise<GraphQLResult<string>> {
    return {data: invites.check(input.code)}
  },
  async listInvites(): Promise<GraphQLResult<RecordValue[] | null>> {
    if (!requireCurrentUser()?.groups.includes('Admin')) return {data: null, errors: [{message: 'Unauthorized'}]}
    return {data: clone(getMockState().invites) as unknown as RecordValue[]}
  },
  async checkAvailability(input: {username?: string; email?: string}): Promise<GraphQLResult<RecordValue>> {
    return {data: checkAvailability(input)}
  },
  async findLinkCandidate(): Promise<GraphQLResult<RecordValue>> {
    if (getMockState().flags.forceLinkCandidateFailure) return {data: null, errors: [{message: 'Lookup failed'}]} as unknown as GraphQLResult<RecordValue>
    const candidate = getMockState().flags.linkCandidate

    if (candidate) {
      return {data: {found: true, ...candidate}}
    }

    return {data: {found: false}}
  },
  async listGroupMembers(input: {groupName: string}): Promise<GraphQLResult<string[]>> {
    const members = Object.values(getMockState().auth.usersById).filter((user) => user.groups.includes(input.groupName))
    return {data: members.map((user) => user.userId)}
  },
  async search(input: {query: string; includeClosed?: boolean | null}): Promise<GraphQLResult<RecordValue | null>> {
    const flags = getMockState().flags
    if (flags.forceSearchFailure) return {data: null, errors: [{message: 'Mock: forced search failure'}]}
    const current = requireCurrentUser()
    return {
      data: runMockSearch({
        query: input.query,
        caller: current ? {groups: current.groups} : null,
        records: getModelRecords,
        forceRateLimit: flags.forceSearchRateLimit,
        includeClosed: input.includeClosed === true,
      }) as unknown as RecordValue,
    }
  },
  async fetchUrlMetadata(input: {url: string}): Promise<GraphQLResult<RecordValue>> {
    // The Lambda found nothing (site unreachable): an empty result, as the real query answers.
    if (getMockState().flags.forceUrlMetadataFailure) return {data: {}}
    return {
      data: {
        title: 'Mock title',
        description: 'Mock metadata description',
        faviconUrl: `${input.url.replace(/\/+$/, '')}/favicon.ico`,
      },
    }
  },
}

// The staff MFA rule of the `mfa` / `set-user-group` Lambdas, on a mock user (rules: amplify/modules/users/auth/mfa.ts).
const mockMfaFacts = (user: {passwordSetAt?: string; totpEnabled?: boolean}) => ({
  hasPassword: Boolean(user.passwordSetAt),
  totpEnabled: user.totpEnabled === true,
})

// Turns TOTP off like the Lambda: removes the factor, then the staff roles the user may no longer hold.
const mockTurnOffTotp = (user: NonNullable<ReturnType<typeof requireCurrentUser>>) => {
  if (!user.totpEnabled) return {success: false, reason: 'NO_MFA'}
  user.totpEnabled = false
  const revokedGroups = staffGroupsToRevoke(mockMfaFacts(user), user.groups)
  user.groups = user.groups.filter((group) => !revokedGroups.includes(group))
  const profile = getModelRecords('Profile').find((record) => record.userId === user.userId)
  if (profile && revokedGroups.length > 0) profile.publicGroups = publicGroupsOf(user.groups)
  return {success: true, revokedGroups}
}

const defaultMutations = {
  ...tagAdmin.mutations,
  async setUserGroup(input: {userId: string; groupName: string; inGroup: boolean}): Promise<GraphQLResult<boolean | null>> {
    const current = requireCurrentUser()
    if (!current?.groups.includes('Admin')) return {data: null, errors: [{message: 'Unauthorized: Admin group membership required'}]}
    const target = getMockState().auth.usersById[input.userId]
    if (!target) return {data: null, errors: [{message: `No Cognito user found with sub: ${input.userId}`}]}
    if (input.inGroup && isStaffGroup(input.groupName) && !mayHoldStaffRole(mockMfaFacts(target))) {
      return {data: null, errors: [{message: MFA_REQUIRED}]}
    }
    const without = target.groups.filter((group) => group !== input.groupName)
    target.groups = input.inGroup ? [...without, input.groupName] : without
    const profile = getModelRecords('Profile').find((record) => record.userId === target.userId)
    if (profile) profile.publicGroups = publicGroupsOf(target.groups)
    return {data: true}
  },
  async disableOwnMfa(): Promise<GraphQLResult<RecordValue | null>> {
    const current = requireCurrentUser()
    if (!current) return {data: null, errors: [{message: 'Unauthorized: sign in required'}]}
    return {data: mockTurnOffTotp(current)}
  },
  async resetUserMfa(input: {userId: string}): Promise<GraphQLResult<RecordValue | null>> {
    const current = requireCurrentUser()
    if (!current?.groups.includes('Admin')) return {data: null, errors: [{message: 'Unauthorized: Admin group membership required'}]}
    if (input.userId === current.userId) return {data: {success: false, reason: 'SELF_RESET'}}
    const target = getMockState().auth.usersById[input.userId]
    if (!target) return {data: null, errors: [{message: `No Cognito user found with sub: ${input.userId}`}]}
    return {data: mockTurnOffTotp(target)}
  },
  async setOwnGroup(input: {groupName: string; inGroup: boolean}): Promise<GraphQLResult<boolean | null>> {
    const current = requireCurrentUser()
    if (!current) return {data: null, errors: [{message: 'Unauthorized: sign in required'}]}
    if (!isSelfAssignable(input.groupName)) return {data: null, errors: [{message: 'Unauthorized: group is not self-assignable'}]}
    const without = current.groups.filter((group) => group !== input.groupName)
    current.groups = input.inGroup ? [...without, input.groupName] : without
    // Mirrors the real `setUserGroup`/`setOwnGroup` Lambdas' `syncPublicGroups` call.
    const profile = getModelRecords('Profile').find((record) => record.userId === current.userId)
    if (profile) profile.publicGroups = publicGroupsOf(current.groups)
    return {data: true}
  },
  async linkFederatedAccount(input: {password: string}): Promise<GraphQLResult<RecordValue>> {
    const current = requireCurrentUser()
    if (!current) return {data: {success: false, reason: 'not_authenticated'}}

    if (!current.password || current.password !== input.password) {
      return {data: {success: false, reason: 'invalid_password'}}
    }

    const linkToken = __mockInternals.issueOneTimeTokenForUsername(current.username)
    return {
      data: {
        success: true,
        nativeUsername: current.username,
        linkToken,
      },
    }
  },
  async abandonFederatedSignup(): Promise<GraphQLResult<RecordValue>> {
    return {data: {success: true}}
  },
  // Mock users carry no provider picture, so the wizard falls back to the default avatar.
  async importProviderAvatar(): Promise<GraphQLResult<RecordValue>> {
    return {data: {success: false, reason: 'no_picture'}}
  },
  async beginConnectProvider(): Promise<GraphQLResult<RecordValue>> {
    const current = requireCurrentUser()
    if (!current) return {data: {success: false}}

    const token = __mockInternals.issueOneTimeTokenForUsername(current.username)
    return {
      data: {
        success: true,
        nativeUsername: current.username,
        token,
      },
    }
  },
  async linkAdditionalProvider(input: {nativeUsername: string; token: string}): Promise<GraphQLResult<RecordValue>> {
    const expectedUsername = getMockState().auth.oneTimeTokens[input.token]
    if (!expectedUsername || expectedUsername !== input.nativeUsername) {
      return {data: {success: false, reason: 'invalid_password'}}
    }

    delete getMockState().auth.oneTimeTokens[input.token]
    const linkToken = __mockInternals.issueOneTimeTokenForUsername(input.nativeUsername)
    return {
      data: {
        success: true,
        nativeUsername: input.nativeUsername,
        linkToken,
      },
    }
  },
  async createInvite(input: {note?: string | null}): Promise<GraphQLResult<RecordValue | null>> {
    if (!requireCurrentUser()?.groups.includes('Admin')) return {data: null, errors: [{message: 'Unauthorized'}]}
    return {data: clone(invites.create(input?.note)) as unknown as RecordValue}
  },
  async revokeInvite(input: {code: string}): Promise<GraphQLResult<boolean | null>> {
    if (!requireCurrentUser()?.groups.includes('Admin')) return {data: null, errors: [{message: 'Unauthorized'}]}
    return {data: invites.revoke(input.code)}
  },
  async claimNativeUsername(input: {username: string; inviteCode?: string | null}): Promise<GraphQLResult<RecordValue>> {
    const current = requireCurrentUser()
    if (!current) return {data: {success: false, reason: 'not_authenticated'}}

    const availability = checkAvailability({username: input.username})
    if (!availability.usernameAvailable && current.username !== input.username) {
      return {data: {success: false, reason: 'username_taken'}}
    }

    // Like the Lambda: a new social user pays with an invite. (`newgooglesignup` stands for a user who already did.)
    if (BETA && parseFederatedUsername(current.username)) {
      if (!invites.reserve(input.inviteCode, {username: input.username, email: current.email})) {
        return {data: {success: false, reason: 'invite_invalid'}}
      }
      invites.redeem(input.username)
    }

    current.username = input.username
    const linkToken = __mockInternals.issueOneTimeTokenForUsername(input.username)
    return {
      data: {
        success: true,
        nativeUsername: input.username,
        linkToken,
      },
    }
  },
  async setInitialPassword(input: {newPassword: string}): Promise<GraphQLResult<RecordValue>> {
    const current = requireCurrentUser()
    if (!current) return {data: {success: false, reason: 'not_authenticated'}}
    current.password = input.newPassword
    current.passwordSetAt = new Date().toISOString()
    return {data: {success: true}}
  },
  async notifyPasswordChanged(): Promise<GraphQLResult<RecordValue>> {
    return {data: {success: true}}
  },
  async retakeStoreScreenshot(): Promise<GraphQLResult<boolean>> {
    return {data: true}
  },
  // Stand in for the store-screenshot Lambda: staff only, the flag blocks captures, the file (screenshotKey) goes.
  async removeStoreScreenshot(input: {storeId: string; reason: string}): Promise<GraphQLResult<boolean>> {
    const refuse = (message: string) => ({data: false, errors: [{message}]})
    const current = requireCurrentUser()
    if (!current || !isStaff(current)) return refuse('Unauthorized')
    if (!(SCREENSHOT_REMOVE_REASONS as readonly string[]).includes(input.reason)) return refuse('Invalid input')
    const store = getModelRecords('Store').find((record) => record.id === input.storeId)
    if (!store) return refuse('Store not found')

    const stamp = new Date().toISOString()
    Object.assign(store, {screenshotRemovedAt: stamp, screenshotRemovedReason: input.reason, updatedAt: stamp, lastModifiedBy: current.userId})
    delete store.screenshotKey
    delete store.screenshotFailedAt
    notifyModelObservers('Store')
    return {data: true}
  },
  async allowStoreScreenshot(input: {storeId: string}): Promise<GraphQLResult<boolean>> {
    const refuse = (message: string) => ({data: false, errors: [{message}]})
    const current = requireCurrentUser()
    if (!current || !isStaff(current)) return refuse('Unauthorized')
    const store = getModelRecords('Store').find((record) => record.id === input.storeId)
    if (!store) return refuse('Store not found')

    delete store.screenshotRemovedAt
    delete store.screenshotRemovedReason
    Object.assign(store, {updatedAt: new Date().toISOString(), lastModifiedBy: current.userId})
    if (store.url) store.screenshotKey = `screenshots/${store.id}.jpg`
    notifyModelObservers('Store')
    return {data: true}
  },
  // Stands in for the soft-delete Lambda: same permission check, same audit row, same anonymised comment.
  async softDeleteComment(input: {id: string; reason?: string | null}): Promise<GraphQLResult<boolean>> {
    const refuse = (message: string) => ({data: false, errors: [{message}]})
    const current = requireCurrentUser()
    if (!current) return refuse('Unauthorized')

    const comment = getModelRecords('Comment').find((record) => record.id === input.id)
    if (!comment) return refuse('Comment not found')
    if (comment.deleted === true) return {data: true}

    const isAuthor = Boolean(comment.owner) && comment.owner === current.userId
    const isModerator = current.groups.some((group) => group === 'Admin' || group === 'Moderator')
    if (!isAuthor && !isModerator) return refuse('Unauthorized')

    const reason = !isAuthor && typeof input.reason === 'string' ? input.reason.trim().slice(0, 500) : ''
    const {audit} = softDeleteRows(nextMockId, current, comment, new Date().toISOString(), reason || undefined)
    getModelRecords('AuditLog').push(audit)
    notifyModelObservers('Comment')
    return {data: true}
  },
  async addLocation(input: {storeId: string; postcode: string; houseNumber: number; addition?: string | null; label?: string | null}): Promise<GraphQLResult<LocationResult | null>> {
    const current = requireCurrentUser()
    if (!current) return {data: null, errors: [{message: 'Unauthorized'}]}
    // Only the store's owner and the moderators add a shop themselves; anyone else suggests one through the generic feedback.
    if (!ownsStore(input.storeId, current.userId) && !isStaff(current)) return {data: null, errors: [{message: 'Unauthorized'}]}
    if (getMockState().flags.forceAddressLookupFailure) return {data: {error: 'LOOKUP_FAILED'}}

    const postcode = normalisePostcode(input.postcode)
    const houseNumber = Number(input.houseNumber)
    const address = postcode && Number.isInteger(houseNumber) && houseNumber >= 1 && houseNumber <= 99999
      ? geocodeMock(postcode, houseNumber, input.addition)
      : null
    if (!address) return {data: {error: 'ADDRESS_NOT_FOUND'}}

    const fields = {storeId: input.storeId, ...addressRecord(address, input.label)}
    // A closed branch still is a branch: the same address cannot be added again. A deleted one can.
    if (getModelRecords('Location').some((record) => !record.deletedAt && sameAddress(record, fields))) return {data: {error: 'DUPLICATE'}}

    const stamp = new Date().toISOString()
    const id = nextMockId('location')
    getModelRecords('Location').push({id, ...fields, suggestedBy: current.userId, approvedBy: current.userId, createdAt: stamp, updatedAt: stamp})
    notifyModelObservers('Location')
    auditLocation(current, input.storeId, 'create', fields)
    return {data: {id}}
  },
  async removeLocation(input: {id: string; reason?: string | null}): Promise<GraphQLResult<boolean>> {
    const refuse = (message: string) => ({data: false, errors: [{message}]})
    const current = requireCurrentUser()
    if (!current) return refuse('Unauthorized')
    const location = getModelRecords('Location').find((record) => record.id === input.id && !record.deletedAt)
    if (!location) return {data: true}
    if (!isStaff(current) && !ownsStore(location.storeId, current.userId)) return refuse('Unauthorized')

    const stamp = new Date().toISOString()
    location.deletedAt = stamp
    location.updatedAt = stamp
    notifyModelObservers('Location')
    auditLocation(current, location.storeId, 'delete', location, input.reason ?? null)
    return {data: true}
  },
  async removeStoreLocations(input: {storeId: string}): Promise<GraphQLResult<boolean>> {
    const current = requireCurrentUser()
    if (!current) return {data: false, errors: [{message: 'Unauthorized'}]}
    if (!isStaff(current) && !ownsStore(input.storeId, current.userId)) return {data: false, errors: [{message: 'Unauthorized'}]}
    removeRecords('Location', (record) => record.storeId === input.storeId)
    return {data: true}
  },
  // Reports and suggested edits: see feedback.ts (same arguments, results, errors and effects as the Lambda).
  // `proposedValue` arrives as a JSON string (AWSJSON) and rows / items hand it back as one.
  async reportTarget(input: {targetModule: string; targetId: string; reason: string; relatedTargetId?: string | null; subTargetId?: string | null; note?: string | null}): Promise<GraphQLResult<RecordValue | null>> {
    return answerFeedback(() => ({...feedback.reportTarget(input)}))
  },
  async suggestEdit(input: {targetModule: string; targetId: string; field: string; proposedValue: unknown; note?: string | null}): Promise<GraphQLResult<RecordValue | null>> {
    return answerFeedback(() => ({...feedback.suggestEdit(input)}))
  },
  async decideReport(input: {id: string; decision: string; note?: string | null; action?: string | null; text?: string | null}): Promise<GraphQLResult<RecordValue | null>> {
    return answerFeedback(() => ({...feedback.decideReport(input)}))
  },
  async decideSuggestion(input: {id: string; decision: string; declineReason?: string | null}): Promise<GraphQLResult<RecordValue | null>> {
    return answerFeedback(() => ({...feedback.decideSuggestion(input)}))
  },
  async reopenStore(input: {storeId: string}): Promise<GraphQLResult<RecordValue | null>> {
    return answerFeedback(() => ({...feedback.reopenStore(input)}))
  },
  async unpublishStore(input: {storeId: string; reason?: string | null; note?: string | null}): Promise<GraphQLResult<RecordValue | null>> {
    return answerFeedback(() => ({...feedback.unpublishStore(input)}))
  },
  async unpublishTip(input: {tipId: string; reason?: string | null; note?: string | null}): Promise<GraphQLResult<RecordValue | null>> {
    return answerFeedback(() => ({...feedback.unpublishTip(input)}))
  },
  async dismissFeedback(input: {id: string; kind: string}): Promise<GraphQLResult<boolean | null>> {
    return answerFeedback(() => feedback.dismissFeedback(input))
  },
  // Stands in for the cleanup Lambda: removes the row (the real one also deletes S3 objects and CDN copies).
  async removeFeaturedCosplay(input: {id: string}): Promise<GraphQLResult<boolean>> {
    if (getMockState().flags.forceFeaturedRemoveFailure) return {data: false}
    const source = getModelRecords('FeaturedCosplay')
    const idx = source.findIndex((record) => record.id === input.id)
    if (idx === -1) return {data: false}
    source.splice(idx, 1)
    notifyModelObservers('FeaturedCosplay')
    return {data: true}
  },
}

const buildModels = () => {
  const modelNames = Object.keys(getMockState().data.recordsByModel)
  return Object.fromEntries(modelNames.map((name) => [name, createModelApi(name)]))
}

// Test hook: one model call as the current user, through the same code the app's `useData()` reaches.
if (typeof window !== 'undefined' && window.__E2E_MOCK__) {
  window.__E2E_MOCK__.callModel = async (model, op, input) => {
    const api = buildModels()[model] as unknown as Record<string, (input?: unknown) => Promise<{data: unknown; errors?: Array<{message: string}>}>> | undefined
    if (!api) throw new Error(`Unknown model ${model}`)
    return JSON.parse(JSON.stringify(await api[op]!(input)))
  }
}

export function generateClient<_TSchema>(_options?: unknown): {
  models: Record<string, ReturnType<typeof createModelApi>>
  queries: typeof defaultQueries & Record<string, (...args: any[]) => Promise<GraphQLResult<any>>>
  mutations: typeof defaultMutations & Record<string, (...args: any[]) => Promise<GraphQLResult<any>>>
  __session: () => Promise<Awaited<ReturnType<typeof fetchAuthSession>>>
} {
  return {
    models: buildModels(),
    queries: new Proxy(defaultQueries as typeof defaultQueries & Record<string, (...args: any[]) => Promise<GraphQLResult<any>>>, {
      get(target, prop: string) {
        if (prop in target) return target[prop]
        return async () => ({data: null, errors: [{message: `Unknown query: ${prop}`}]})
      },
    }),
    mutations: new Proxy(defaultMutations as typeof defaultMutations & Record<string, (...args: any[]) => Promise<GraphQLResult<any>>>, {
      get(target, prop: string) {
        if (prop in target) return target[prop]
        return async () => ({data: {success: true}})
      },
    }),
    __session: fetchAuthSession,
  }
}
