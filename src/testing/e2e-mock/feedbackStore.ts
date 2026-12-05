import {cleanSuggestionValue, isOneOf, readSuggestionValue, sameSuggestionValue, type SuggestionValue} from '../../modules/feedback/core'
import {
  FIELD_SPECS,
  REPORT_REASONS,
  type ReportReason,
  type SuggestibleField,
  STORE_UNPUBLISH_REASONS,
  SUGGESTIBLE_FIELDS,
  type UnpublishReason,
} from '../../modules/stores/storeFeedback'
import {normalizeStoreUrl, storeUrlProblem} from '../../modules/stores/utils/storeUrl'
import {
  cleanText,
  isId,
  isStaff,
  MockRefusal,
  type FeedbackResult,
  type FeedbackToolkit,
  type MockFeedbackAdapter,
  type ReportConfirmation,
  type Row,
  type SuggestionApplication,
  type TargetContext,
} from './feedback'
import {MAX_NOTE_LENGTH} from '../../modules/feedback/core'

/**
 * The stores' adapter of the mock feedback core (the mirror of the Lambda's `targets/store.ts`): the live `Store` row and
 * its `Draft`, what a confirmed report does (close, website down, take offline), how an accepted suggestion is written
 * (including the owner's draft and a new website's pictures), and the two store-only operations `unpublishStore` and
 * `reopenStore`. A module that takes reports adds an adapter like this one.
 */

export interface MockStoreOperations {
  unpublishStore(args: Row): FeedbackResult
  reopenStore(args: Row): FeedbackResult
}

const STORE = 'Store'
const STORE_KIND = 'store'

export function createStoreAdapter(kit: FeedbackToolkit): {adapter: MockFeedbackAdapter; operations: MockStoreOperations} {
  const {rows, find, iso} = kit

  /** The live Store row (not deleted), its Draft, and whether the caller owns it (live owner or draft owner). */
  function context(storeId: string, sub: string): TargetContext {
    const row = find(STORE, storeId)
    const draft = rows('Draft').find((candidate) => candidate.entityType === STORE && candidate.entityId === storeId)
    const live = row && !row.deletedAt ? row : undefined
    return {row, live, draft, owned: Boolean(sub) && (row?.owner === sub || draft?.owner === sub)}
  }

  const updateStore = (store: Row, set: Row, remove: string[] = []) => kit.update(STORE, store, set, remove)
  const tellOwner = (live: Row, caller: ReportConfirmation['caller'], request: {type: string; target: {kind: string; id: string}; params?: Record<string, unknown>}) =>
    kit.tellOwner(STORE, live.owner, caller, request)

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

  /** The value a suggestion proposes, cleaned and (for a website) normalised like the editor does it. */
  function cleanValue(field: string, raw: unknown): SuggestionValue | undefined {
    if (!isOneOf(SUGGESTIBLE_FIELDS, field)) return undefined
    const cleaned = cleanSuggestionValue(FIELD_SPECS[field], raw)
    if (field !== 'url' || typeof cleaned !== 'string') return cleaned
    return storeUrlProblem(cleaned) ? undefined : normalizeStoreUrl(cleaned)
  }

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
    kit.env.changed('Draft', 'update', draft)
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
    const draft = rows('Draft').find((row) => row.entityType === STORE && row.entityId === store.id)
    if (!draft?.payload) return
    try {
      const payload = typeof draft.payload === 'string' ? JSON.parse(draft.payload) : {...draft.payload}
      // Only a draft that now holds the new address (it took the suggestion) takes the new icon with it.
      if (payload.url === url) {
        draft.payload = JSON.stringify({...payload, faviconUrl: favicon})
        draft.updatedAt = iso()
        kit.env.changed('Draft', 'update', draft)
      }
    } catch {
      // an unreadable payload is left alone, like the Lambda
    }
  }

  function onReportConfirmed({caller, context: ctx, live, report, note, unpublishReason: picked, stamp}: ReportConfirmation): {after?: () => void} {
    const reason = report.reason as ReportReason
    let unpublishReason: UnpublishReason | undefined

    if (reason === 'closed') {
      updateStore(live, {closedAt: stamp, updatedAt: stamp})
      kit.audit(caller, STORE, live.id, {field: 'closedAt', oldValue: null, newValue: stamp, targetUserId: live.owner})
    } else if (reason === 'website_dead') {
      updateStore(live, {websiteDownAt: stamp, updatedAt: stamp})
      kit.audit(caller, STORE, live.id, {field: 'websiteDownAt', oldValue: null, newValue: stamp, targetUserId: live.owner})
    } else if (reason === 'duplicate' || reason === 'scam') {
      // The moderator may pick another reason than the report's; an owner confirming a report on their own store gives none.
      const chosen: UnpublishReason = isOneOf(STORE_UNPUBLISH_REASONS, picked) ? picked : reason
      unpublishReason = isStaff(caller) && !ctx.owned ? chosen : undefined
      const {set, unset} = unpublishFields(unpublishReason, note, chosen === 'duplicate' ? report.relatedTargetId : undefined)
      const before = live.published
      updateStore(live, set, unset)
      kit.audit(caller, STORE, live.id, {field: 'published', oldValue: before, newValue: false, targetUserId: live.owner, reason: unpublishReason ?? reason})
    }

    // Told once the reporter has been: the owner hears the store went offline or closed.
    return {
      after() {
        if (unpublishReason) tellOwner(live, caller, {type: 'unpublished', target: {kind: STORE_KIND, id: live.id}, params: {reason: unpublishReason}})
        if (reason === 'closed') tellOwner(live, caller, {type: 'storeClosed', target: {kind: STORE_KIND, id: live.id}})
      },
    }
  }

  function applySuggestion({caller, context: ctx, live, suggestion, field, value, before, stamp}: SuggestionApplication): {after?: () => void} {
    const key = field as SuggestibleField
    const attribute = FIELD_SPECS[key].attribute
    const clears = value === null
    const unset: string[] = clears ? [attribute] : []
    // A new website is a new chance: the "may be down" marker goes.
    if (key === 'url') unset.push('websiteDownAt')
    updateStore(live, {updatedAt: stamp, ...(clears ? {} : {[attribute]: value})}, unset)
    patchDraft(ctx.draft, key, value, before)
    kit.audit(caller, STORE, live.id, {field: attribute, oldValue: before, newValue: value, targetUserId: suggestion.owner})
    return key === 'url' ? {after: () => refreshWebsite(live, value as string)} : {}
  }

  const adapter: MockFeedbackAdapter = {
    module: STORE,
    targetKind: STORE_KIND,
    reasons: REPORT_REASONS,
    relatedReasons: ['duplicate'],
    suggestible: FIELD_SPECS,
    context,
    // Anyone may report or suggest on a store that is public; staff and the owner also see an offline one.
    isPublic: (live) => live.published === true,
    exists: (storeId) => {
      const other = find(STORE, storeId)
      return Boolean(other && !other.deletedAt)
    },
    labelOf: (row) => String(row.name ?? row.id ?? ''),
    noChange: (live, reason) => (reason === 'closed' && Boolean(live.closedAt)) || (reason === 'website_dead' && (Boolean(live.websiteDownAt) || !live.url)),
    cleanValue,
    readValue: (field, live) => readSuggestionValue(FIELD_SPECS[field as SuggestibleField], live),
    onReportConfirmed,
    applySuggestion,
  }

  // -- the store-only operations -------------------------------------------------------------------------------------

  function unpublishStore(args: Row): FeedbackResult {
    const caller = kit.requireUser()
    const {storeId} = args
    const note = cleanText(args.note, MAX_NOTE_LENGTH)
    if (!isId(storeId) || note === null) return {error: 'INVALID_INPUT'}

    const ctx = context(storeId, caller.userId)
    if (!isStaff(caller) && !ctx.owned) throw new MockRefusal('Unauthorized')
    if (!ctx.live) return {error: 'TARGET_NOT_FOUND'}
    if (ctx.live.published !== true) return {error: 'NO_CHANGE'}

    // A moderator acting on somebody else's store must say why; an owner (staff or not) acting on their own does not.
    const needsReason = isStaff(caller) && !ctx.owned
    if (needsReason && !isOneOf(STORE_UNPUBLISH_REASONS, args.reason)) return {error: 'INVALID_INPUT'}
    const reason = needsReason ? (args.reason as UnpublishReason) : undefined

    const {set, unset} = unpublishFields(reason, note, undefined)
    updateStore(ctx.live, set, unset)
    kit.audit(caller, STORE, storeId, {field: 'published', oldValue: true, newValue: false, targetUserId: ctx.live.owner, reason})
    if (reason) tellOwner(ctx.live, caller, {type: 'unpublished', target: {kind: STORE_KIND, id: storeId}, params: {reason}})
    return {id: storeId}
  }

  function reopenStore(args: Row): FeedbackResult {
    const caller = kit.requireUser()
    const {storeId} = args
    if (!isId(storeId)) return {error: 'INVALID_INPUT'}

    const ctx = context(storeId, caller.userId)
    if (!isStaff(caller) && !ctx.owned) throw new MockRefusal('Unauthorized')
    if (!ctx.live) return {error: 'TARGET_NOT_FOUND'}
    if (!ctx.live.closedAt) return {error: 'NO_CHANGE'}

    const closedAt = ctx.live.closedAt
    updateStore(ctx.live, {updatedAt: iso()}, ['closedAt'])
    kit.audit(caller, STORE, storeId, {field: 'closedAt', oldValue: closedAt, newValue: null, targetUserId: ctx.live.owner})
    tellOwner(ctx.live, caller, {type: 'storeReopened', target: {kind: STORE_KIND, id: storeId}})
    return {id: storeId}
  }

  return {adapter, operations: {unpublishStore, reopenStore}}
}
