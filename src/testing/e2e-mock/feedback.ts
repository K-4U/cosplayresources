import {
  isDeclineReason,
  MAX_NOTE_LENGTH,
  MAX_OPEN_ITEMS,
  MAX_SENDS_PER_HOUR,
  sameSuggestionValue,
  type FieldSpec,
  type SuggestionValue,
} from '../../modules/feedback/core'
import {createStoreAdapter, type MockStoreOperations} from './feedbackStore'

/**
 * The mock's stand-in for the `feedback` Lambda (`amplify/modules/feedback/functions/feedback/src/core.ts`, the pure core): the same checks,
 * error codes, audit rows, notifications and limits, in memory and at once. The core knows nothing about stores: what a
 * module can be reported for, which fields take suggestions and what a confirmed report does is a `MockFeedbackAdapter`
 * (the stores' is `feedbackStore.ts`), exactly like the Lambda's `FeedbackTargetAdapter`. Everything that touches the mock
 * (rows, user, clock, notifier) comes in through `MockFeedbackEnv`, so the unit test runs it without a browser.
 * Design: brainstorms/2026-12-05-generic-feedback-design.md.
 */

export type Row = Record<string, any>
/**
 * A notification request as the core builds it: the module and type are data here (each module declares its own), so the
 * registry's per-type typing cannot apply. `mockNotify` checks the request against the module's declaration at run time.
 */
export interface NotifyRequest {
  module: string
  type: string
  to?: string
  actor?: string
  target: {kind: string; id: string}
  params?: Record<string, unknown>
}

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
  markHandled(module: string, target: {kind: string; id: string}, by: MockFeedbackCaller): void
  newId(prefix: string): string
  now(): Date
  /** The per-user hourly send counter (`feedback#<sub>#<hour window>` -> count). */
  sends: Record<string, number>
  /** `forceFeedbackRateLimit`: the two submit mutations answer RATE_LIMITED (retry after 30 seconds). */
  forceRateLimit(): boolean
}

export type FeedbackError = 'INVALID_INPUT' | 'TARGET_NOT_FOUND' | 'NOT_FOUND' | 'NO_CHANGE' | 'RATE_LIMITED' | 'TOO_MANY_OPEN' | 'ALREADY_DECIDED' | 'NOT_ALLOWED'
export interface FeedbackResult {
  id?: string
  error?: FeedbackError
  retryAfter?: number
}
export interface FeedbackItem {
  id: string
  kind: 'report' | 'suggestion'
  targetModule: string
  targetId: string
  reason?: string
  relatedTargetId?: string
  field?: string
  proposedValue?: string
  baseValue?: string
  note?: string
  outdated?: boolean
  createdAt?: string
}

/** A refused caller: the Lambda throws `ForbiddenError`, the client sees a GraphQL error. */
export class MockRefusal extends Error {}

/**
 * The notification types the core sends, in ONE place (the module declares them with `feedbackNotificationTypes`).
 * `reportFiled` / `suggestionFiled` alert staff; `reportReceived` / `suggestionReceived` tell the target's owner;
 * `reportDecided` / `suggestionDecided` tell the person who filed it. Params hold codes only, never text a person typed.
 */
export const FEEDBACK_NOTIFICATIONS = {
  reportFiled: 'reportFiled',
  suggestionFiled: 'suggestionFiled',
  reportReceived: 'reportReceived',
  suggestionReceived: 'suggestionReceived',
  reportDecided: 'reportDecided',
  suggestionDecided: 'suggestionDecided',
} as const

const MODERATOR_GROUPS = ['Admin', 'Moderator']
const HOUR_SECONDS = 3600
const MAX_AUDIT_VALUE = 1000

export const isStaff = (caller: MockFeedbackCaller) => caller.groups.some((group) => MODERATOR_GROUPS.includes(group))
export const isId = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 128

export function cleanText(value: unknown, max: number): string | undefined | null {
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

const has = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key)

export const compact = (row: Row): Row => Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined))

/** The target as the adapter finds it for one caller. */
export interface TargetContext {
  /** The row, deleted or not. */
  row?: Row
  /** The row when it is not deleted. */
  live?: Row
  /** The owner's draft of it, if the module has drafts. */
  draft?: Row
  /** The caller owns it (live owner or draft owner). */
  owned: boolean
}

/** What the generic core hands a module's hook: who, which target, which report or suggestion. */
export interface ReportConfirmation {
  caller: MockFeedbackCaller
  context: TargetContext
  live: Row
  report: Row
  note?: string
  /** The reason the moderator picked for taking the target offline, when the confirm dialog offered one. */
  unpublishReason?: unknown
  stamp: string
}

export interface SuggestionApplication {
  caller: MockFeedbackCaller
  context: TargetContext
  live: Row
  suggestion: Row
  field: string
  value: SuggestionValue
  before: SuggestionValue
  stamp: string
}

/** What a module plugs into the mock: the mirror of the Lambda's `FeedbackTargetAdapter`. */
export interface MockFeedbackAdapter {
  /** `Store` */
  module: string
  /** What a notification target of this module's entity is called (`store`): its link and key. */
  targetKind: string
  reasons: readonly string[]
  /** The reasons that need `relatedTargetId` (store: `duplicate`). */
  relatedReasons: readonly string[]
  /** The suggestible fields; an empty object means the module takes no suggestions. */
  suggestible: Record<string, FieldSpec>
  context(targetId: string, sub: string): TargetContext
  /** Anyone may report or suggest on a public target; staff and the owner also see an offline one. */
  isPublic(live: Row): boolean
  /** The other target of a related-target report exists. */
  exists(targetId: string): boolean
  labelOf(row: Row): string
  /** The report would change nothing (the store is closed already). */
  noChange(live: Row, reason: string): boolean
  cleanValue(field: string, raw: unknown): SuggestionValue | undefined
  readValue(field: string, live: Row): SuggestionValue
  /** What a confirmed report does to the target. Returns what to do once the reporter has been told. */
  onReportConfirmed(confirmation: ReportConfirmation): {after?: () => void}
  /** Writes an accepted suggestion to the live row (and wherever else the module keeps it). Returns what to do afterwards. */
  applySuggestion(application: SuggestionApplication): {after?: () => void}
}

/** The helpers an adapter factory gets: the same rows, clock, audit and notifier the core uses. */
export interface FeedbackToolkit {
  env: MockFeedbackEnv
  rows(model: string): Row[]
  find(model: string, id: string): Row | undefined
  iso(): string
  /** Writes fields onto a row in place (the Lambda's UpdateItem): `set` then `remove`. */
  update(model: string, row: Row, set: Row, remove?: string[]): void
  audit(caller: MockFeedbackCaller, module: string, targetId: string, entry: {field: string; oldValue?: unknown; newValue?: unknown; targetUserId?: string; reason?: string}): void
  /** Tells the target's owner, unless the owner is the caller. */
  tellOwner(module: string, ownerId: string | undefined, caller: MockFeedbackCaller, request: {type: string; target: {kind: string; id: string}; params?: Record<string, unknown>}): void
  requireUser(): MockFeedbackCaller
}

export type MockFeedbackAdapterFactory = (toolkit: FeedbackToolkit) => {adapter: MockFeedbackAdapter}

export function createMockFeedback(env: MockFeedbackEnv, options: {adapters?: MockFeedbackAdapterFactory[]} = {}) {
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

  function update(model: string, row: Row, set: Row, remove: string[] = []) {
    Object.assign(row, set)
    for (const name of remove) delete row[name]
    env.changed(model, 'update', row)
  }

  function audit(caller: MockFeedbackCaller, module: string, targetId: string, entry: {field: string; oldValue?: unknown; newValue?: unknown; targetUserId?: string; reason?: string}) {
    const stamp = iso()
    const row = compact({
      id: env.newId('auditlog'), actorId: caller.userId, actorName: caller.username, entityType: module, entityId: targetId,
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

  const tellOwner: FeedbackToolkit['tellOwner'] = (module, ownerId, caller, request) => {
    if (ownerId && ownerId !== caller.userId) {
      env.notify({module, to: ownerId, actor: caller.userId, ...request})
    }
  }

  const toolkit: FeedbackToolkit = {env, rows, find, iso, update, audit, tellOwner, requireUser}

  // The stores' adapter is always there; a module adds its own factory.
  const store = createStoreAdapter(toolkit)
  const adapters = new Map<string, MockFeedbackAdapter>()
  for (const {adapter} of [{adapter: store.adapter}, ...(options.adapters ?? []).map((factory) => factory(toolkit))]) adapters.set(adapter.module, adapter)
  const adapterOf = (module: unknown): MockFeedbackAdapter | undefined => typeof module === 'string' ? adapters.get(module) : undefined

  /** Counts this call in the caller's hourly window; seconds to wait when the budget is used up. */
  function hourlyRetryAfter(sub: string): number | undefined {
    if (env.forceRateLimit()) return 30
    const seconds = Math.floor(env.now().getTime() / 1000)
    const window = Math.floor(seconds / HOUR_SECONDS)
    const key = `feedback#${sub}#${window}`
    env.sends[key] = (env.sends[key] ?? 0) + 1
    return env.sends[key]! > MAX_SENDS_PER_HOUR ? (window + 1) * HOUR_SECONDS - seconds : undefined
  }

  const openItemCount = (sub: string) =>
    ['Report', 'Suggestion'].reduce((total, model) => total + rows(model).filter((row) => row.owner === sub && row.status === 'open').length, 0)

  function submitChecks(adapter: MockFeedbackAdapter, caller: MockFeedbackCaller, targetId: string): FeedbackResult | {live: Row; exempt: boolean} {
    const context = adapter.context(targetId, caller.userId)
    const staff = isStaff(caller)
    if (!context.live || (!adapter.isPublic(context.live) && !staff && !context.owned)) return {error: 'TARGET_NOT_FOUND'}

    const retryAfter = hourlyRetryAfter(caller.userId)
    if (retryAfter !== undefined) return {error: 'RATE_LIMITED', retryAfter}
    const exempt = staff || context.owned
    if (!exempt && openItemCount(caller.userId) >= MAX_OPEN_ITEMS) return {error: 'TOO_MANY_OPEN'}
    return {live: context.live, exempt}
  }

  // -- reportTarget --------------------------------------------------------------------------------------------------

  function reportTarget(args: Row): FeedbackResult {
    const caller = requireUser()
    const adapter = adapterOf(args.targetModule)
    const {targetId, reason} = args
    const note = cleanText(args.note, MAX_NOTE_LENGTH)
    if (!adapter || !isId(targetId) || typeof reason !== 'string' || !adapter.reasons.includes(reason) || note === null) return {error: 'INVALID_INPUT'}

    let relatedTargetId: string | undefined
    if (adapter.relatedReasons.includes(reason)) {
      if (!isId(args.relatedTargetId) || args.relatedTargetId === targetId || !adapter.exists(args.relatedTargetId)) return {error: 'INVALID_INPUT'}
      relatedTargetId = args.relatedTargetId
    }

    const checked = submitChecks(adapter, caller, targetId)
    if (!('live' in checked)) return checked
    const {live} = checked
    if (adapter.noChange(live, reason)) return {error: 'NO_CHANGE'}

    const id = env.newId('report')
    const stamp = iso()
    insert('Report', compact({id, targetModule: adapter.module, targetId, reason, relatedTargetId, note, status: 'open', owner: caller.userId, createdAt: stamp, updatedAt: stamp}))
    env.notify({module: adapter.module, type: FEEDBACK_NOTIFICATIONS.reportFiled, actor: caller.userId, target: {kind: 'report', id}, params: {reason}})
    tellOwner(adapter.module, live.owner, caller, {type: FEEDBACK_NOTIFICATIONS.reportReceived, target: {kind: adapter.targetKind, id: targetId}, params: {reason}})
    return {id}
  }

  // -- suggestEdit ---------------------------------------------------------------------------------------------------

  function suggestEdit(args: Row): FeedbackResult {
    const caller = requireUser()
    const adapter = adapterOf(args.targetModule)
    const {targetId, field} = args
    const note = cleanText(args.note, MAX_NOTE_LENGTH)
    if (!adapter || !isId(targetId) || typeof field !== 'string' || !has(adapter.suggestible, field) || note === null) return {error: 'INVALID_INPUT'}
    const proposed = adapter.cleanValue(field, parseJson(args.proposedValue))
    if (proposed === undefined) return {error: 'INVALID_INPUT'}

    const checked = submitChecks(adapter, caller, targetId)
    if (!('live' in checked)) return checked
    const {live} = checked
    const base = adapter.readValue(field, live)
    if (sameSuggestionValue(proposed, base)) return {error: 'NO_CHANGE'}

    // One open suggestion per (person, target, field): the new one replaces the old one.
    const replaced = rows('Suggestion').filter((row) => row.targetModule === adapter.module && row.targetId === targetId && row.owner === caller.userId && row.field === field && row.status === 'open')

    const id = env.newId('suggestion')
    const stamp = iso()
    insert('Suggestion', compact({
      id, targetModule: adapter.module, targetId, field, proposedValue: JSON.stringify(proposed), baseValue: JSON.stringify(base), note,
      status: 'open', owner: caller.userId, createdAt: stamp, updatedAt: stamp,
    }))
    for (const row of replaced) remove('Suggestion', row.id)
    env.notify({module: adapter.module, type: FEEDBACK_NOTIFICATIONS.suggestionFiled, actor: caller.userId, target: {kind: 'suggestion', id}, params: {field}})
    tellOwner(adapter.module, live.owner, caller, {type: FEEDBACK_NOTIFICATIONS.suggestionReceived, target: {kind: adapter.targetKind, id: targetId}, params: {field}})
    return {id}
  }

  // -- decideReport --------------------------------------------------------------------------------------------------

  function decideReport(args: Row): FeedbackResult {
    const caller = requireUser()
    if (!isId(args?.id) || (args.decision !== 'confirm' && args.decision !== 'dismiss')) return {error: 'INVALID_INPUT'}
    const note = cleanText(args.note, MAX_NOTE_LENGTH)
    if (note === null) return {error: 'INVALID_INPUT'}

    const report = find('Report', args.id)
    if (!report) return {error: 'NOT_FOUND'}
    const adapter = adapterOf(report.targetModule)
    if (!adapter) return {error: 'NOT_FOUND'}
    const context = adapter.context(report.targetId, caller.userId)
    if (!isStaff(caller) && !context.owned) throw new MockRefusal('Unauthorized')
    if (report.status !== 'open') return {error: 'ALREADY_DECIDED'}

    const confirm = args.decision === 'confirm'
    const live = context.live
    if (confirm && !live) return {error: 'TARGET_NOT_FOUND'}

    const stamp = iso()
    const confirmed = confirm && live
      ? adapter.onReportConfirmed({caller, context, live, report, note, unpublishReason: args.unpublishReason, stamp})
      : {}

    Object.assign(report, compact({
      status: confirm ? 'confirmed' : 'dismissed', decidedBy: caller.userId, decidedAt: stamp, updatedAt: stamp,
      decisionNote: note || undefined,
    }))
    env.changed('Report', 'update', report)

    if (report.owner && report.owner !== caller.userId) {
      env.notify({
        module: adapter.module, type: FEEDBACK_NOTIFICATIONS.reportDecided, to: report.owner, actor: caller.userId,
        target: {kind: adapter.targetKind, id: report.targetId},
        params: {outcome: confirm ? 'confirmed' : 'dismissed'},
      })
    }
    env.markHandled(adapter.module, {kind: 'report', id: report.id}, caller)
    confirmed.after?.()
    return {id: report.id}
  }

  // -- decideSuggestion ----------------------------------------------------------------------------------------------

  function decideSuggestion(args: Row): FeedbackResult {
    const caller = requireUser()
    if (!isId(args?.id) || (args.decision !== 'accept' && args.decision !== 'decline')) return {error: 'INVALID_INPUT'}
    const accept = args.decision === 'accept'
    if (!accept && !isDeclineReason(args.declineReason)) return {error: 'INVALID_INPUT'}

    const suggestion = find('Suggestion', args.id)
    if (!suggestion) return {error: 'NOT_FOUND'}
    const adapter = adapterOf(suggestion.targetModule)
    if (!adapter) return {error: 'NOT_FOUND'}
    const context = adapter.context(suggestion.targetId, caller.userId)
    if (!isStaff(caller) && !context.owned) throw new MockRefusal('Unauthorized')
    if (suggestion.status !== 'open') return {error: 'ALREADY_DECIDED'}
    const live = context.live
    if (!live) return {error: 'TARGET_NOT_FOUND'}

    const field = suggestion.field as string
    if (!has(adapter.suggestible, field)) return {error: 'INVALID_INPUT'}
    const stamp = iso()
    let afterwards: (() => void) | undefined

    if (accept) {
      const value = adapter.cleanValue(field, parseJson(suggestion.proposedValue))
      if (value === undefined) return {error: 'INVALID_INPUT'}
      const before = adapter.readValue(field, live)
      // Already what the target says (another suggestion got there first): accepted, nothing to write.
      if (!sameSuggestionValue(value, before)) {
        afterwards = adapter.applySuggestion({caller, context, live, suggestion, field, value, before, stamp}).after
      }
      Object.assign(suggestion, {status: 'accepted', decidedBy: caller.userId, decidedAt: stamp, updatedAt: stamp})
    } else {
      Object.assign(suggestion, {status: 'declined', declineReason: args.declineReason, decidedBy: caller.userId, decidedAt: stamp, updatedAt: stamp})
      audit(caller, adapter.module, suggestion.targetId, {field: 'suggestion', newValue: `declined: ${field}`, targetUserId: suggestion.owner, reason: args.declineReason})
    }
    env.changed('Suggestion', 'update', suggestion)

    afterwards?.()
    if (suggestion.owner && suggestion.owner !== caller.userId) {
      env.notify({
        module: adapter.module, type: FEEDBACK_NOTIFICATIONS.suggestionDecided, to: suggestion.owner, actor: caller.userId,
        target: {kind: adapter.targetKind, id: suggestion.targetId},
        params: {decision: accept ? 'accepted' : 'declined', field, ...(!accept ? {reason: args.declineReason} : {})},
      })
    }
    env.markHandled(adapter.module, {kind: 'suggestion', id: suggestion.id}, caller)
    return {id: suggestion.id}
  }

  // -- dismissFeedback -----------------------------------------------------------------------------------------------

  /** The author clears their own report or suggestion from the target's page (a decided one stays until they do). */
  function dismissFeedback(args: Row): boolean {
    const caller = requireUser()
    if (!isId(args?.id) || (args.kind !== 'report' && args.kind !== 'suggestion')) throw new MockRefusal('Invalid input')
    const model = args.kind === 'report' ? 'Report' : 'Suggestion'
    const row = find(model, args.id)
    if (!row) return false
    if (row.owner !== caller.userId) throw new MockRefusal('Unauthorized')
    remove(model, row.id)
    return true
  }

  // -- the queues ----------------------------------------------------------------------------------------------------

  function toItem(adapter: MockFeedbackAdapter, kind: 'report' | 'suggestion', row: Row, live: Row | undefined): FeedbackItem {
    if (kind === 'report') {
      return compact({
        id: row.id, kind, targetModule: row.targetModule, targetId: row.targetId, reason: row.reason, relatedTargetId: row.relatedTargetId,
        note: row.note, createdAt: row.createdAt,
      }) as unknown as FeedbackItem
    }
    const outdated = Boolean(live) && has(adapter.suggestible, row.field) && !sameSuggestionValue(parseJson(row.baseValue), adapter.readValue(row.field, live!))
    return compact({
      id: row.id, kind, targetModule: row.targetModule, targetId: row.targetId, field: row.field, proposedValue: row.proposedValue, baseValue: row.baseValue,
      note: row.note, outdated, createdAt: row.createdAt,
    }) as unknown as FeedbackItem
  }

  const byAge = (a: FeedbackItem, b: FeedbackItem) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? ''))

  /** The open reports and suggestions of ONE target, for its owner (and staff). */
  function targetFeedback(args: Row): FeedbackItem[] {
    const caller = requireUser()
    const adapter = adapterOf(args?.targetModule)
    if (!adapter || !isId(args?.targetId)) throw new MockRefusal('Invalid id')
    const context = adapter.context(args.targetId, caller.userId)
    if (!isStaff(caller) && !context.owned) throw new MockRefusal('Unauthorized')
    const here = (row: Row) => row.targetModule === adapter.module && row.targetId === args.targetId && row.status === 'open'
    return [
      ...rows('Report').filter(here).map((row) => toItem(adapter, 'report', row, context.live)),
      ...rows('Suggestion').filter(here).map((row) => toItem(adapter, 'suggestion', row, context.live)),
    ].sort(byAge)
  }

  /** Everything open for ONE module, target by target: the moderators' queue. */
  function reviewQueue(args: Row): FeedbackItem[] {
    requireStaff()
    const adapter = adapterOf(args?.targetModule)
    if (!adapter) throw new MockRefusal('Invalid module')
    const open = (row: Row) => row.targetModule === adapter.module && row.status === 'open'
    return [
      ...rows('Report').filter(open).map((row) => toItem(adapter, 'report', row, undefined)),
      ...rows('Suggestion').filter(open).map((row) => toItem(adapter, 'suggestion', row, adapter.context(row.targetId, '').live)),
    ].sort(byAge)
  }

  return {
    reportTarget, suggestEdit, decideReport, decideSuggestion, dismissFeedback, targetFeedback, reviewQueue,
    // The stores' own operations (they take a store offline, bring a closed one back): same Lambda, store adapter.
    ...(store.operations satisfies MockStoreOperations),
  }
}

export type MockFeedback = ReturnType<typeof createMockFeedback>