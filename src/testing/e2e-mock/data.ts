import {__mockInternals, fetchAuthSession} from './auth'
import {getMockState, nextMockId} from './state'
import {runMockSearch} from './search'
import {addressRecord, geocodeMock, normalisePostcode} from './locations'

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

  const source = getModelRecords(modelName)
  for (const observer of observers) {
    observer.callback({
      items: clone(source.filter((record) => applyFilter(record, observer.filter))),
      isSynced: true,
    })
  }
}

type RecordEvent = 'create' | 'update'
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
      recordObserversByModel.set(modelName, {create: new Set(), update: new Set()})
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
      const source = getModelRecords(modelName)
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
      const source = getModelRecords(modelName)
      const found = source.find((record) => matchesIdentifier(record, identifier, identifierFields)) ?? null
      return {data: clone(found)}
    },
    async create(input: RecordValue): Promise<GraphQLResult<RecordValue | null>> {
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

      source.push(record)
      notifyModelObservers(modelName)
      notifyRecordObservers(modelName, 'create', record)
      return {data: clone(record)}
    },
    async update(input: RecordValue): Promise<GraphQLResult<RecordValue | null>> {
      const source = getModelRecords(modelName)
      const idx = source.findIndex((record) => matchesIdentifier(record, input, identifierFields))
      if (idx === -1) {
        return {data: null, errors: [{message: `${modelName} not found`}]}
      }

      source[idx] = {
        ...source[idx],
        ...clone(input),
        updatedAt: new Date().toISOString(),
      }
      notifyModelObservers(modelName)
      notifyRecordObservers(modelName, 'update', source[idx]!)
      return {data: clone(source[idx])}
    },
    onCreate(options: {filter?: RecordValue} = {}) {
      return subscribeToRecords(modelName, 'create', options)
    },
    onUpdate(options: {filter?: RecordValue} = {}) {
      return subscribeToRecords(modelName, 'update', options)
    },
    async delete(identifier: RecordValue): Promise<GraphQLResult<RecordValue | null>> {
      const source = getModelRecords(modelName)
      const idx = source.findIndex((record) => matchesIdentifier(record, identifier, identifierFields))
      if (idx === -1) {
        return {data: null}
      }

      const [removed] = source.splice(idx, 1)
      notifyModelObservers(modelName)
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
            items: clone(getModelRecords(modelName).filter((record) => applyFilter(record, options.filter))),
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

const requireCurrentUser = () => {
  const userId = getMockState().auth.currentUserId
  if (!userId) {
    return null
  }
  return getMockState().auth.usersById[userId] ?? null
}

// --- shop addresses (the `store-locations` Lambda) ------------------------------------------------------------
// Same permission rules and results as the Lambda: the store's owner (or a Moderator/Admin) adds an address that is
// live at once, anyone else only suggests one; refusals the user can fix come back in `error`, not as a GraphQL error.
type LocationResult = {kind?: string | null; id?: string | null; error?: string | null; retryAfter?: number | null}
const REJECT_REASONS = ['duplicate', 'not_a_shop', 'wrong_address', 'other']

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
    newValue: `${location.street} ${location.houseNumber}${location.houseLetter ?? ''}, ${location.city}`,
    ...(reason ? {reason} : {}), createdAt: stamp, updatedAt: stamp,
  })
}

const defaultQueries = {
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
  async checkAvailability(input: {username?: string; email?: string}): Promise<GraphQLResult<RecordValue>> {
    return {data: checkAvailability(input)}
  },
  async findLinkCandidate(): Promise<GraphQLResult<RecordValue>> {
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
  async search(input: {query: string}): Promise<GraphQLResult<RecordValue | null>> {
    const flags = getMockState().flags
    if (flags.forceSearchFailure) return {data: null, errors: [{message: 'Mock: forced search failure'}]}
    const current = requireCurrentUser()
    return {
      data: runMockSearch({
        query: input.query,
        caller: current ? {groups: current.groups} : null,
        records: getModelRecords,
        forceRateLimit: flags.forceSearchRateLimit,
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

const defaultMutations = {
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
  async claimNativeUsername(input: {username: string}): Promise<GraphQLResult<RecordValue>> {
    const current = requireCurrentUser()
    if (!current) return {data: {success: false, reason: 'not_authenticated'}}

    const availability = checkAvailability({username: input.username})
    if (!availability.usernameAvailable && current.username !== input.username) {
      return {data: {success: false, reason: 'username_taken'}}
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

    const now = new Date().toISOString()
    const parent = comment.storeId ? ['stores', comment.storeId] : comment.tipId ? ['tips', comment.tipId] : comment.newsItemId ? ['news', comment.newsItemId] : null
    const reason = !isAuthor && typeof input.reason === 'string' ? input.reason.trim().slice(0, 500) : ''
    getModelRecords('AuditLog').push({
      id: nextMockId('auditlog'),
      actorId: current.userId,
      actorName: current.username,
      entityType: 'Comment',
      entityId: comment.id,
      action: 'soft_delete',
      ...(comment.owner ? {targetUserId: comment.owner} : {}),
      ...(parent ? {entityPath: `/${parent[0]}/${parent[1]}#comment-${comment.id}`} : {}),
      ...(comment.content ? {oldValue: comment.content} : {}),
      ...(reason ? {reason} : {}),
      createdAt: now,
      updatedAt: now,
    })

    Object.assign(comment, {content: '', deleted: true, updatedAt: now})
    delete comment.owner
    delete comment.commentType
    notifyModelObservers('Comment')
    return {data: true}
  },
  async addLocation(input: {storeId: string; postcode: string; houseNumber: number; addition?: string | null; label?: string | null}): Promise<GraphQLResult<LocationResult | null>> {
    const current = requireCurrentUser()
    if (!current) return {data: null, errors: [{message: 'Unauthorized'}]}
    if (getMockState().flags.forceAddressLookupFailure) return {data: {error: 'LOOKUP_FAILED'}}

    const postcode = normalisePostcode(input.postcode)
    const houseNumber = Number(input.houseNumber)
    const address = postcode && Number.isInteger(houseNumber) && houseNumber >= 1 && houseNumber <= 99999
      ? geocodeMock(postcode, houseNumber, input.addition)
      : null
    if (!address) return {data: {error: 'ADDRESS_NOT_FOUND'}}

    const fields = {storeId: input.storeId, ...addressRecord(address, input.label)}
    const duplicate = getModelRecords('Location').some((record) => !record.deletedAt && sameAddress(record, fields))
      || getModelRecords('LocationSuggestion').some((record) => record.owner === current.userId && record.status === 'pending' && sameAddress(record, fields))
    if (duplicate) return {data: {error: 'DUPLICATE'}}

    const stamp = new Date().toISOString()
    if (ownsStore(input.storeId, current.userId) || isStaff(current)) {
      const id = nextMockId('location')
      getModelRecords('Location').push({id, ...fields, suggestedBy: current.userId, approvedBy: current.userId, createdAt: stamp, updatedAt: stamp})
      notifyModelObservers('Location')
      auditLocation(current, input.storeId, 'create', fields)
      return {data: {kind: 'approved', id}}
    }

    const pending = getModelRecords('LocationSuggestion').filter((record) => record.owner === current.userId && record.status === 'pending')
    if (pending.length >= 20) return {data: {error: 'RATE_LIMITED', retryAfter: 3600}}
    // A new suggestion of an address that was turned down replaces the old answer.
    removeRecords('LocationSuggestion', (record) => record.owner === current.userId && record.status === 'rejected' && sameAddress(record, fields))
    const id = nextMockId('suggestion')
    getModelRecords('LocationSuggestion').push({id, ...fields, status: 'pending', owner: current.userId, createdAt: stamp, updatedAt: stamp})
    notifyModelObservers('LocationSuggestion')
    return {data: {kind: 'pending', id}}
  },
  async reviewLocation(input: {id: string; decision: string; reason?: string | null; note?: string | null}): Promise<GraphQLResult<boolean>> {
    const refuse = (message: string) => ({data: false, errors: [{message}]})
    const current = requireCurrentUser()
    if (!current || !isStaff(current)) return refuse('Unauthorized')
    const suggestion = getModelRecords('LocationSuggestion').find((record) => record.id === input.id)
    if (!suggestion) return {data: false}

    const stamp = new Date().toISOString()
    if (input.decision === 'approve') {
      // Same address already live (approved by someone else meanwhile): nothing changes, like the Lambda.
      const same = getModelRecords('Location').some((record) => !record.deletedAt && record.storeId === suggestion.storeId && record.postcode === suggestion.postcode
        && record.houseNumber === suggestion.houseNumber && (record.houseLetter ?? '') === (suggestion.houseLetter ?? '') && (record.houseNumberAddition ?? '') === (suggestion.houseNumberAddition ?? ''))
      if (same) return {data: false}
      const {id: _id, status: _status, owner, rejectReason: _reason, rejectNote: _note, reviewedBy: _by, createdAt: _created, updatedAt: _updated, ...address} = suggestion
      getModelRecords('Location').push({id: nextMockId('location'), ...address, suggestedBy: owner, approvedBy: current.userId, createdAt: stamp, updatedAt: stamp})
      removeRecords('LocationSuggestion', (record) => record.id === suggestion.id)
      notifyModelObservers('Location')
      auditLocation(current, suggestion.storeId, 'create', suggestion)
      return {data: true}
    }
    if (input.decision !== 'reject' || !REJECT_REASONS.includes(String(input.reason))) return refuse('A reject needs a reason')
    Object.assign(suggestion, {status: 'rejected', rejectReason: input.reason, rejectNote: input.note?.trim().slice(0, 200) || undefined, reviewedBy: current.userId, updatedAt: stamp})
    notifyModelObservers('LocationSuggestion')
    auditLocation(current, suggestion.storeId, 'delete', suggestion, String(input.reason))
    return {data: true}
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
    for (const flag of getModelRecords('LocationFlag')) if (flag.locationId === location.id && flag.status === 'open') Object.assign(flag, {status: 'resolved', resolvedBy: current.userId})
    notifyModelObservers('Location')
    notifyModelObservers('LocationFlag')
    auditLocation(current, location.storeId, 'delete', location, input.reason ?? null)
    return {data: true}
  },
  async removeSuggestion(input: {id: string}): Promise<GraphQLResult<boolean>> {
    const refuse = (message: string) => ({data: false, errors: [{message}]})
    const current = requireCurrentUser()
    if (!current) return refuse('Unauthorized')
    const suggestion = getModelRecords('LocationSuggestion').find((record) => record.id === input.id)
    if (!suggestion) return {data: true}
    if (suggestion.owner !== current.userId && !isStaff(current)) return refuse('Unauthorized')
    removeRecords('LocationSuggestion', (record) => record.id === input.id)
    return {data: true}
  },
  async flagLocation(input: {locationId: string; reason: string; note?: string | null}): Promise<GraphQLResult<LocationResult | null>> {
    const current = requireCurrentUser()
    if (!current) return {data: null, errors: [{message: 'Unauthorized'}]}
    const location = getModelRecords('Location').find((record) => record.id === input.locationId && !record.deletedAt)
    if (!location) return {data: {error: 'ADDRESS_NOT_FOUND'}}
    if (getModelRecords('LocationFlag').some((record) => record.locationId === location.id && record.owner === current.userId && record.status === 'open')) {
      return {data: {error: 'DUPLICATE'}}
    }
    const stamp = new Date().toISOString()
    const id = nextMockId('flag')
    getModelRecords('LocationFlag').push({
      id, locationId: location.id, storeId: location.storeId, reason: input.reason, ...(input.note?.trim() ? {note: input.note.trim().slice(0, 200)} : {}),
      status: 'open', owner: current.userId, createdAt: stamp, updatedAt: stamp,
    })
    notifyModelObservers('LocationFlag')
    return {data: {kind: 'flagged', id}}
  },
  async resolveFlag(input: {id: string; outcome: string}): Promise<GraphQLResult<boolean>> {
    const refuse = (message: string) => ({data: false, errors: [{message}]})
    const current = requireCurrentUser()
    if (!current || !isStaff(current)) return refuse('Unauthorized')
    const flag = getModelRecords('LocationFlag').find((record) => record.id === input.id)
    if (!flag) return {data: false}
    Object.assign(flag, {status: 'resolved', resolvedBy: current.userId, updatedAt: new Date().toISOString()})
    notifyModelObservers('LocationFlag')
    if (input.outcome === 'removed') return defaultMutations.removeLocation({id: flag.locationId, reason: flag.reason})
    return {data: true}
  },
  async removeStoreLocations(input: {storeId: string}): Promise<GraphQLResult<boolean>> {
    const current = requireCurrentUser()
    if (!current) return {data: false, errors: [{message: 'Unauthorized'}]}
    if (!isStaff(current) && !ownsStore(input.storeId, current.userId)) return {data: false, errors: [{message: 'Unauthorized'}]}
    for (const model of ['Location', 'LocationSuggestion', 'LocationFlag']) removeRecords(model, (record) => record.storeId === input.storeId)
    return {data: true}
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
