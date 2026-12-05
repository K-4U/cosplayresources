import {
  cleanSuggestionValue,
  FIELD_SPECS,
  isDeclineReason,
  isReportReason,
  isSuggestibleField,
  isUnpublishReason,
  liveSuggestionValue,
  MAX_NOTE_LENGTH,
  MAX_OPEN_ITEMS,
  MAX_SENDS_PER_HOUR,
  sameSuggestionValue,
  type ReportReason,
  type SuggestibleField,
  type SuggestionValue,
  type UnpublishReason,
} from '../../modules/stores/storeFeedback'
import {normalizeStoreUrl, storeUrlProblem} from '../../modules/stores/utils/storeUrl'
import type {mockNotify} from './notifications'

/**
 * The mock's stand-in for the `store-reports` Lambda (`amplify/functions/store-reports/reports.ts`, the pure core): the
 * same checks, error codes, effects on `Store` / `Draft`, audit rows, notifications and limits, in memory and at once.
 * Everything that touches the mock (rows, user, clock, notifier) comes in through `MockFeedbackEnv`, so the unit test
 * runs it without a browser. Spec: brainstorms/2026-12-04-store-reports-and-suggestions-spec.md.
 */

type Row = Record<string, any>
type NotifyRequest = Parameters<typeof mockNotify>[1]

export interface MockFeedbackCaller {
  userId: string
  username: string
  groups: string[]
}

export interface MockFeedbackEnv {
  /** The signed-in mock user, or null for a guest. */
  caller(): MockFeedbackCaller | null
  records(model: string): Row[]
  /** A row was created / updated / deleted (observers fire like AppSync's). */
  changed(model: string, event: 'create' | 'update' | 'delete', record: Row): void
  notify(request: NotifyRequest): void
  markHandled(target: {kind: string; id: string}, by: MockFeedbackCaller): void
  newId(prefix: string): string
  now(): Date
  /** The per-user hourly send counter (`storeFeedback#<sub>#<hour window>` -> count). */
  sends: Record<string, number>
  /** `forceStoreFeedbackRateLimit`: the two submit mutations answer RATE_LIMITED (retry after 30 seconds). */
  forceRateLimit(): boolean
}

export type FeedbackError = 'INVALID_INPUT' | 'STORE_NOT_FOUND' | 'NOT_FOUND' | 'NO_CHANGE' | 'RATE_LIMITED' | 'TOO_MANY_OPEN' | 'ALREADY_DECIDED' | 'NOT_ALLOWED'
export interface FeedbackResult {
  id?: string
  error?: FeedbackError
  retryAfter?: number
}
export interface FeedbackItem {
  id: string
  kind: 'report' | 'suggestion'
  storeId: string
  reason?: string
  duplicateOfStoreId?: string
  field?: string
  proposedValue?: string
  baseValue?: string
  note?: string
  outdated?: boolean
  createdAt?: string
}

/** A refused caller: the Lambda throws `ForbiddenError`, the client sees a GraphQL error. */
export class MockRefusal extends Error {}

const MODERATOR_GROUPS = ['Admin', 'Moderator']
const HOUR_SECONDS = 3600
const MAX_AUDIT_VALUE = 1000

const isStaff = (caller: MockFeedbackCaller) => caller.groups.some((group) => MODERATOR_GROUPS.includes(group))
const isId = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 128

function cleanText(value: unknown, max: number): string | undefined | null {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') return null
  const text = value.trim()
  if (text.length > max) return null
  return text || undefined
}

/** AWSJSON arrives as a JSON string; a value that is not valid JSON is taken as it is. */
export function parseJson(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}

const shorten = (value: unknown): string => {
  const text = typeof value === 'string' ? value : JSON.stringify(value ?? null)
  return text.length > MAX_AUDIT_VALUE ? `${text.slice(0, MAX_AUDIT_VALUE - 1)}…` : text
}

const compact = (row: Row): Row => Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined))

export function createMockStoreFeedback(env: MockFeedbackEnv) {
  const rows = (model: string) => env.records(model)
  const find = (model: string, id: string) => rows(model).find((row) => row.id === id)
  const iso = () => env.now().toISOString()

  function requireUser(): MockFeedbackCaller {
    const caller = env.caller()
    if (!caller) throw new MockRefusal('Unauthorized')
    return caller
  }

  function requireStaff(): MockFeedbackCaller {
    const caller = requireUser()
    if (!isStaff(caller)) throw new MockRefusal('Unauthorized')
    return caller
  }

  /** The live Store row (not deleted), its Draft, and whether the caller owns it (live owner or draft owner). */
  function storeContext(storeId: string, sub: string) {
    const store = find('Store', storeId)
    const draft = rows('Draft').find((row) => row.entityType === 'Store' && row.entityId === storeId)
    const live = store && !store.deletedAt ? store : undefined
    return {store, draft, live, owned: Boolean(sub) && (store?.owner === sub || draft?.owner === sub)}
  }

  /** Writes fields onto a Store row in place (the Lambda's UpdateItem): `set` then `remove`. */
  function updateStore(store: Row, set: Row, remove: string[] = []) {
    Object.assign(store, set)
    for (const name of remove) delete store[name]
    env.changed('Store', 'update', store)
  }

  function audit(caller: MockFeedbackCaller, storeId: string, entry: {field: string; oldValue?: unknown; newValue?: unknown; targetUserId?: string; reason?: string}) {
    const stamp = iso()
    const row = compact({
      id: env.newId('auditlog'), actorId: caller.userId, actorName: caller.username, entityType: 'Store', entityId: storeId,
      field: entry.field, action: 'update',
      oldValue: entry.oldValue === undefined ? undefined : shorten(entry.oldValue),
      newValue: entry.newValue === undefined ? undefined : shorten(entry.newValue),
      targetUserId: entry.targetUserId, reason: entry.reason, createdAt: stamp, updatedAt: stamp,
    })
    rows('AuditLog').push(row)
    env.changed('AuditLog', 'create', row)
  }

  function insert(model: string, row: Row) {
    rows(model).push(row)
    env.changed(model, 'create', row)
  }

  function remove(model: string, id: string) {
    const list = rows(model)
    const index = list.findIndex((row) => row.id === id)
    if (index === -1) return
    const [removed] = list.splice(index, 1)
    env.changed(model, 'delete', removed!)
  }

  /** Counts this call in the caller's hourly window; seconds to wait when the budget is used up. */
  function hourlyRetryAfter(sub: string): number | undefined {
    if (env.forceRateLimit()) return 30
    const seconds = Math.floor(env.now().getTime() / 1000)
    const window = Math.floor(seconds / HOUR_SECONDS)
    const key = `storeFeedback#${sub}#${window}`
    env.sends[key] = (env.sends[key] ?? 0) + 1
    return env.sends[key]! > MAX_SENDS_PER_HOUR ? (window + 1) * HOUR_SECONDS - seconds : undefined
  }

  const openItemCount = (sub: string) =>
    ['StoreReport', 'StoreSuggestion'].reduce((total, model) => total + rows(model).filter((row) => row.owner === sub && row.status === 'open').length, 0)

  function submitChecks(caller: MockFeedbackCaller, storeId: string): FeedbackResult | {live: Row; exempt: boolean} {
    const context = storeContext(storeId, caller.userId)
    const staff = isStaff(caller)
    // Anyone may report or suggest, but only for a store that is public; staff and the owner also see an offline one.
    if (!context.live || (context.live.published !== true && !staff && !context.owned)) return {error: 'STORE_NOT_FOUND'}

    const retryAfter = hourlyRetryAfter(caller.userId)
    if (retryAfter !== undefined) return {error: 'RATE_LIMITED', retryAfter}
    const exempt = staff || context.owned
    if (!exempt && openItemCount(caller.userId) >= MAX_OPEN_ITEMS) return {error: 'TOO_MANY_OPEN'}
    return {live: context.live, exempt}
  }

  const tellOwner = (live: Row, caller: MockFeedbackCaller, request: {type: string; target: {kind: string; id: string}; params?: Record<string, unknown>}) => {
    if (live.owner && live.owner !== caller.userId) {
      env.notify({module: 'Store', to: live.owner, actor: caller.userId, ...request} as NotifyRequest)
    }
  }

  // -- reportStore ---------------------------------------------------------------------------------------------------

  function reportStore(args: Row): FeedbackResult {
    const caller = requireUser()
    const {storeId, reason} = args
    const note = cleanText(args.note, MAX_NOTE_LENGTH)
    if (!isId(storeId) || !isReportReason(reason) || note === null) return {error: 'INVALID_INPUT'}

    let duplicateOfStoreId: string | undefined
    if (reason === 'duplicate') {
      if (!isId(args.duplicateOfStoreId) || args.duplicateOfStoreId === storeId) return {error: 'INVALID_INPUT'}
      const other = find('Store', args.duplicateOfStoreId)
      if (!other || other.deletedAt) return {error: 'INVALID_INPUT'}
      duplicateOfStoreId = args.duplicateOfStoreId
    }

    const checked = submitChecks(caller, storeId)
    if (!('live' in checked)) return checked
    const {live} = checked
    if ((reason === 'closed' && live.closedAt) || (reason === 'website_dead' && (live.websiteDownAt || !live.url))) return {error: 'NO_CHANGE'}

    const id = env.newId('storereport')
    const stamp = iso()
    insert('StoreReport', compact({id, storeId, reason, duplicateOfStoreId, note, status: 'open', owner: caller.userId, createdAt: stamp, updatedAt: stamp}))
    env.notify({module: 'Store', type: 'storeReportFiled', actor: caller.userId, target: {kind: 'storeReport', id}, params: {reason}})
    tellOwner(live, caller, {type: 'storeReportReceived', target: {kind: 'store', id: storeId}, params: {reason}})
    return {id}
  }

  // -- suggestStoreEdit ----------------------------------------------------------------------------------------------

  /** The value a suggestion proposes, cleaned and (for a website) normalised like the editor does it. */
  function proposedValueOf(field: SuggestibleField, raw: unknown): SuggestionValue | undefined {
    const cleaned = cleanSuggestionValue(field, parseJson(raw))
    if (field !== 'url' || typeof cleaned !== 'string') return cleaned
    return storeUrlProblem(cleaned) ? undefined : normalizeStoreUrl(cleaned)
  }

  function suggestStoreEdit(args: Row): FeedbackResult {
    const caller = requireUser()
    const {storeId, field} = args
    const note = cleanText(args.note, MAX_NOTE_LENGTH)
    if (!isId(storeId) || !isSuggestibleField(field) || note === null) return {error: 'INVALID_INPUT'}
    const proposed = proposedValueOf(field, args.proposedValue)
    if (proposed === undefined) return {error: 'INVALID_INPUT'}

    const checked = submitChecks(caller, storeId)
    if (!('live' in checked)) return checked
    const {live} = checked
    const base = liveSuggestionValue(field, live)
    if (sameSuggestionValue(proposed, base)) return {error: 'NO_CHANGE'}

    // One open suggestion per (person, store, field): the new one replaces the old one.
    const replaced = rows('StoreSuggestion').filter((row) => row.storeId === storeId && row.owner === caller.userId && row.field === field && row.status === 'open')

    const id = env.newId('storesuggestion')
    const stamp = iso()
    insert('StoreSuggestion', compact({
      id, storeId, field, proposedValue: JSON.stringify(proposed), baseValue: JSON.stringify(base), note,
      status: 'open', owner: caller.userId, createdAt: stamp, updatedAt: stamp,
    }))
    for (const row of replaced) remove('StoreSuggestion', row.id)
    env.notify({module: 'Store', type: 'storeSuggestionFiled', actor: caller.userId, target: {kind: 'storeSuggestion', id}, params: {field}})
    tellOwner(live, caller, {type: 'storeSuggestionReceived', target: {kind: 'store', id: storeId}, params: {field}})
    return {id}
  }

  // -- taking a store offline / closing it ---------------------------------------------------------------------------

  /**
   * The store fields of an unpublish. A moderator's carries WHY (the owner's banner); an owner unpublishing their own
   * store carries none, and the fields of an earlier unpublish are cleared so no stale banner can come back.
   */
  function unpublishFields(withReason: UnpublishReason | undefined, note: string | undefined, duplicateOfStoreId: string | undefined) {
    const stamp = iso()
    const set: Row = {published: false, updatedAt: stamp}
    const unset: string[] = []
    if (withReason) {
      set.unpublishedReason = withReason
      set.unpublishedAt = stamp
    } else unset.push('unpublishedReason', 'unpublishedAt')
    if (withReason && note) set.unpublishedNote = note
    else unset.push('unpublishedNote')
    if (withReason === 'duplicate' && duplicateOfStoreId) set.duplicateOfStoreId = duplicateOfStoreId
    else unset.push('duplicateOfStoreId')
    return {set, unset}
  }

  function unpublishStore(args: Row): FeedbackResult {
    const caller = requireUser()
    const {storeId} = args
    const note = cleanText(args.note, MAX_NOTE_LENGTH)
    if (!isId(storeId) || note === null) return {error: 'INVALID_INPUT'}

    const context = storeContext(storeId, caller.userId)
    if (!isStaff(caller) && !context.owned) throw new MockRefusal('Unauthorized')
    if (!context.live) return {error: 'STORE_NOT_FOUND'}
    if (context.live.published !== true) return {error: 'NO_CHANGE'}

    // A moderator acting on somebody else's store must say why; an owner (staff or not) acting on their own does not.
    const needsReason = isStaff(caller) && !context.owned
    if (needsReason && !isUnpublishReason(args.reason)) return {error: 'INVALID_INPUT'}
    const reason = needsReason ? (args.reason as UnpublishReason) : undefined

    const {set, unset} = unpublishFields(reason, note, undefined)
    updateStore(context.live, set, unset)
    audit(caller, storeId, {field: 'published', oldValue: true, newValue: false, targetUserId: context.live.owner, reason})
    if (reason) tellOwner(context.live, caller, {type: 'unpublished', target: {kind: 'store', id: storeId}, params: {reason}})
    return {id: storeId}
  }

  function reopenStore(args: Row): FeedbackResult {
    const caller = requireUser()
    const {storeId} = args
    if (!isId(storeId)) return {error: 'INVALID_INPUT'}

    const context = storeContext(storeId, caller.userId)
    if (!isStaff(caller) && !context.owned) throw new MockRefusal('Unauthorized')
    if (!context.live) return {error: 'STORE_NOT_FOUND'}
    if (!context.live.closedAt) return {error: 'NO_CHANGE'}

    const closedAt = context.live.closedAt
    updateStore(context.live, {updatedAt: iso()}, ['closedAt'])
    audit(caller, storeId, {field: 'closedAt', oldValue: closedAt, newValue: null, targetUserId: context.live.owner})
    tellOwner(context.live, caller, {type: 'storeReopened', target: {kind: 'store', id: storeId}})
    return {id: storeId}
  }

  // -- decideReport --------------------------------------------------------------------------------------------------

  function decideReport(args: Row): FeedbackResult {
    const caller = requireUser()
    if (!isId(args?.id) || (args.decision !== 'confirm' && args.decision !== 'dismiss')) return {error: 'INVALID_INPUT'}
    const note = cleanText(args.note, MAX_NOTE_LENGTH)
    if (note === null) return {error: 'INVALID_INPUT'}

    const report = find('StoreReport', args.id)
    if (!report) return {error: 'NOT_FOUND'}
    const context = storeContext(report.storeId, caller.userId)
    if (!isStaff(caller) && !context.owned) throw new MockRefusal('Unauthorized')
    if (report.status !== 'open') return {error: 'ALREADY_DECIDED'}

    const confirm = args.decision === 'confirm'
    const live = context.live
    if (confirm && !live) return {error: 'STORE_NOT_FOUND'}

    const stamp = iso()
    const reason = report.reason as ReportReason
    let unpublishReason: UnpublishReason | undefined

    if (confirm && live) {
      if (reason === 'closed') {
        updateStore(live, {closedAt: stamp, updatedAt: stamp})
        audit(caller, live.id, {field: 'closedAt', oldValue: null, newValue: stamp, targetUserId: live.owner})
      } else if (reason === 'website_dead') {
        updateStore(live, {websiteDownAt: stamp, updatedAt: stamp})
        audit(caller, live.id, {field: 'websiteDownAt', oldValue: null, newValue: stamp, targetUserId: live.owner})
      } else if (reason === 'duplicate' || reason === 'scam') {
        // The moderator may pick another reason than the report's; an owner confirming a report on their own store gives none.
        const picked: UnpublishReason = isUnpublishReason(args.unpublishReason) ? args.unpublishReason : reason
        unpublishReason = isStaff(caller) && !context.owned ? picked : undefined
        const {set, unset} = unpublishFields(unpublishReason, note, picked === 'duplicate' ? report.duplicateOfStoreId : undefined)
        const before = live.published
        updateStore(live, set, unset)
        audit(caller, live.id, {field: 'published', oldValue: before, newValue: false, targetUserId: live.owner, reason: unpublishReason ?? reason})
      }
    }

    Object.assign(report, compact({
      status: confirm ? 'confirmed' : 'dismissed', decidedBy: caller.userId, decidedAt: stamp, updatedAt: stamp,
      decisionNote: note || undefined,
    }))
    env.changed('StoreReport', 'update', report)

    if (report.owner && report.owner !== caller.userId) {
      env.notify({
        module: 'Store', type: 'storeReportDecided', to: report.owner, actor: caller.userId,
        target: {kind: 'store', id: report.storeId}, params: {outcome: confirm ? 'confirmed' : 'dismissed'},
      } as NotifyRequest)
    }
    env.markHandled({kind: 'storeReport', id: report.id}, caller)
    if (live && unpublishReason) tellOwner(live, caller, {type: 'unpublished', target: {kind: 'store', id: live.id}, params: {reason: unpublishReason}})
    if (live && confirm && reason === 'closed') tellOwner(live, caller, {type: 'storeClosed', target: {kind: 'store', id: live.id}})
    return {id: report.id}
  }

  // -- decideSuggestion ----------------------------------------------------------------------------------------------

  /**
   * What an accepted suggestion does to the owner's Draft (if there is one): a field the draft has not touched takes the
   * new value, so the next Publish does not undo it; a field the draft changed keeps its own value and is marked in
   * `conflictFields` so the editor can say so.
   */
  function patchDraft(draft: Row | undefined, field: SuggestibleField, value: SuggestionValue, liveBefore: SuggestionValue) {
    if (!draft?.payload) return
    let payload: Row
    try {
      payload = typeof draft.payload === 'string' ? JSON.parse(draft.payload) : {...draft.payload}
    } catch {
      return
    }
    const key = FIELD_SPECS[field].payloadKey
    if (sameSuggestionValue(payload[key], liveBefore)) {
      draft.payload = JSON.stringify({...payload, [key]: value})
    } else {
      draft.conflictFields = [...new Set<string>([...((draft.conflictFields ?? []) as string[]), key])]
    }
    draft.updatedAt = iso()
    env.changed('Draft', 'update', draft)
  }

  /** A new website means new pictures: the favicon is read again, a new screenshot is started (the old one stays). Faked. */
  function refreshWebsite(store: Row, url: string) {
    let favicon: string
    try {
      favicon = `${new URL(url).origin}/favicon.ico`
    } catch {
      return
    }
    delete store.screenshotFailedAt
    updateStore(store, {faviconUrl: favicon, updatedAt: iso()})
    const draft = rows('Draft').find((row) => row.entityType === 'Store' && row.entityId === store.id)
    if (!draft?.payload) return
    try {
      const payload = typeof draft.payload === 'string' ? JSON.parse(draft.payload) : {...draft.payload}
      // Only a draft that now holds the new address (it took the suggestion) takes the new icon with it.
      if (payload.url === url) {
        draft.payload = JSON.stringify({...payload, faviconUrl: favicon})
        draft.updatedAt = iso()
        env.changed('Draft', 'update', draft)
      }
    } catch {
      // an unreadable payload is left alone, like the Lambda
    }
  }

  function decideSuggestion(args: Row): FeedbackResult {
    const caller = requireUser()
    if (!isId(args?.id) || (args.decision !== 'accept' && args.decision !== 'decline')) return {error: 'INVALID_INPUT'}
    const accept = args.decision === 'accept'
    if (!accept && !isDeclineReason(args.declineReason)) return {error: 'INVALID_INPUT'}

    const suggestion = find('StoreSuggestion', args.id)
    if (!suggestion) return {error: 'NOT_FOUND'}
    const context = storeContext(suggestion.storeId, caller.userId)
    if (!isStaff(caller) && !context.owned) throw new MockRefusal('Unauthorized')
    if (suggestion.status !== 'open') return {error: 'ALREADY_DECIDED'}
    const live = context.live
    if (!live) return {error: 'STORE_NOT_FOUND'}

    const field = suggestion.field as SuggestibleField
    if (!isSuggestibleField(field)) return {error: 'INVALID_INPUT'}
    const stamp = iso()
    let urlChanged: string | undefined

    if (accept) {
      const value = proposedValueOf(field, suggestion.proposedValue)
      if (value === undefined) return {error: 'INVALID_INPUT'}
      const before = liveSuggestionValue(field, live)
      // Already what the store says (another suggestion got there first): accepted, nothing to write.
      if (!sameSuggestionValue(value, before)) {
        const attribute = FIELD_SPECS[field].attribute
        const clears = value === null
        const unset: string[] = clears ? [attribute] : []
        // A new website is a new chance: the "may be down" marker goes.
        if (field === 'url') unset.push('websiteDownAt')
        updateStore(live, {updatedAt: stamp, ...(clears ? {} : {[attribute]: value})}, unset)
        patchDraft(context.draft, field, value, before)
        audit(caller, live.id, {field: attribute, oldValue: before, newValue: value, targetUserId: suggestion.owner})
        if (field === 'url') urlChanged = value as string
      }
      Object.assign(suggestion, {status: 'accepted', decidedBy: caller.userId, decidedAt: stamp, updatedAt: stamp})
    } else {
      Object.assign(suggestion, {status: 'declined', declineReason: args.declineReason, decidedBy: caller.userId, decidedAt: stamp, updatedAt: stamp})
      audit(caller, live.id, {field: 'suggestion', newValue: `declined: ${field}`, targetUserId: suggestion.owner, reason: args.declineReason})
    }
    env.changed('StoreSuggestion', 'update', suggestion)

    if (urlChanged) refreshWebsite(live, urlChanged)
    if (suggestion.owner && suggestion.owner !== caller.userId) {
      env.notify({
        module: 'Store', type: 'storeSuggestionDecided', to: suggestion.owner, actor: caller.userId,
        target: {kind: 'store', id: suggestion.storeId},
        params: {decision: accept ? 'accepted' : 'declined', field, ...(!accept ? {reason: args.declineReason} : {})},
      } as NotifyRequest)
    }
    env.markHandled({kind: 'storeSuggestion', id: suggestion.id}, caller)
    return {id: suggestion.id}
  }

  // -- dismissFeedback -----------------------------------------------------------------------------------------------

  /** The author clears their own report or suggestion from the store page (a decided one stays until they do). */
  function dismissFeedback(args: Row): boolean {
    const caller = requireUser()
    if (!isId(args?.id) || (args.kind !== 'report' && args.kind !== 'suggestion')) throw new MockRefusal('Invalid input')
    const model = args.kind === 'report' ? 'StoreReport' : 'StoreSuggestion'
    const row = find(model, args.id)
    if (!row) return false
    if (row.owner !== caller.userId) throw new MockRefusal('Unauthorized')
    remove(model, row.id)
    return true
  }

  // -- the queues ----------------------------------------------------------------------------------------------------

  function toItem(kind: 'report' | 'suggestion', row: Row, live: Row | undefined): FeedbackItem {
    if (kind === 'report') {
      return compact({
        id: row.id, kind, storeId: row.storeId, reason: row.reason, duplicateOfStoreId: row.duplicateOfStoreId,
        note: row.note, createdAt: row.createdAt,
      }) as unknown as FeedbackItem
    }
    const field = row.field as SuggestibleField
    const outdated = Boolean(live) && isSuggestibleField(field) && !sameSuggestionValue(parseJson(row.baseValue), liveSuggestionValue(field, live!))
    return compact({
      id: row.id, kind, storeId: row.storeId, field: row.field, proposedValue: row.proposedValue, baseValue: row.baseValue,
      note: row.note, outdated, createdAt: row.createdAt,
    }) as unknown as FeedbackItem
  }

  const byAge = (a: FeedbackItem, b: FeedbackItem) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? ''))

  /** The open reports and suggestions of ONE store, for its owner (and staff). */
  function storeFeedback(args: Row): FeedbackItem[] {
    const caller = requireUser()
    if (!isId(args?.storeId)) throw new MockRefusal('Invalid id')
    const context = storeContext(args.storeId, caller.userId)
    if (!isStaff(caller) && !context.owned) throw new MockRefusal('Unauthorized')
    return [
      ...rows('StoreReport').filter((row) => row.storeId === args.storeId && row.status === 'open').map((row) => toItem('report', row, context.live)),
      ...rows('StoreSuggestion').filter((row) => row.storeId === args.storeId && row.status === 'open').map((row) => toItem('suggestion', row, context.live)),
    ].sort(byAge)
  }

  /** Everything open, store by store: the moderators' queue. */
  function reviewQueue(): FeedbackItem[] {
    requireStaff()
    const liveOf = (storeId: string) => {
      const store = find('Store', storeId)
      return store && !store.deletedAt ? store : undefined
    }
    return [
      ...rows('StoreReport').filter((row) => row.status === 'open').map((row) => toItem('report', row, undefined)),
      ...rows('StoreSuggestion').filter((row) => row.status === 'open').map((row) => toItem('suggestion', row, liveOf(row.storeId))),
    ].sort(byAge)
  }

  return {reportStore, suggestStoreEdit, decideReport, decideSuggestion, reopenStore, unpublishStore, dismissFeedback, storeFeedback, reviewQueue}
}

export type MockStoreFeedback = ReturnType<typeof createMockStoreFeedback>
