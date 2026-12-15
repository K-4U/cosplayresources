import {isOneOf, MAX_NOTE_LENGTH} from '@/modules/feedback/core'
import {TIP_REPORT_REASONS, TIP_UNPUBLISH_REASONS, type TipUnpublishReason} from '@/modules/tips/tipFeedbackOptions'
import {cleanText, isId, isStaff, MockRefusal, type FeedbackResult, type FeedbackToolkit, type MockFeedbackAdapter, type ReportConfirmation, type Row, type TargetContext} from './feedback'

/**
 * The tips' adapter of the mock feedback core (the mirror of the Lambda's `amplify/modules/tips/feedback-target.ts`): reports
 * only, decided by staff only, one open report per person; confirming either only records the decision or takes the tip
 * offline with a reason (`published` false, `unpublishedReason`, an audit row, the author told).
 */

const TIP = 'Tip'
const TIP_KIND = 'tip'

export function createTipAdapter(kit: FeedbackToolkit): {adapter: MockFeedbackAdapter; operations: {unpublishTip(args: Row): FeedbackResult}} {
  const {find} = kit

  /** The Tip row unless it was deleted; an unpublished tip stays (its reports can still be decided). */
  function context(tipId: string, sub: string): TargetContext {
    const row = find(TIP, tipId)
    const live = row && !row.deletedAt ? row : undefined
    return {row, live, owned: Boolean(sub) && live?.owner === sub}
  }

  /**
   * The tip fields of an unpublish. A moderator's carries WHY (the author's banner); an owner unpublishing their own tip
   * carries none, and the fields of an earlier unpublish are cleared so no stale banner can come back.
   */
  function unpublishFields(reason: TipUnpublishReason | undefined, note: string | undefined) {
    const stamp = kit.iso()
    const set: Row = {published: false, updatedAt: stamp}
    const unset: string[] = []
    if (reason) {
      set.unpublishedReason = reason
      set.unpublishedAt = stamp
    } else unset.push('unpublishedReason', 'unpublishedAt')
    if (reason && note) set.unpublishedNote = note
    else unset.push('unpublishedNote')
    return {set, unset}
  }

  function unpublishTip(args: Row): FeedbackResult {
    const caller = kit.requireUser()
    const {tipId} = args
    const note = cleanText(args.note, MAX_NOTE_LENGTH)
    if (!isId(tipId) || note === null) return {error: 'INVALID_INPUT'}

    const ctx = context(tipId, caller.userId)
    if (!isStaff(caller) && !ctx.owned) throw new MockRefusal('Unauthorized')
    if (!ctx.live) return {error: 'TARGET_NOT_FOUND'}
    if (ctx.live.published !== true) return {error: 'NO_CHANGE'}

    const needsReason = isStaff(caller) && !ctx.owned
    if (needsReason && !isOneOf(TIP_UNPUBLISH_REASONS, args.reason)) return {error: 'INVALID_INPUT'}
    const reason = needsReason ? (args.reason as TipUnpublishReason) : undefined

    const {set, unset} = unpublishFields(reason, note)
    kit.update(TIP, ctx.live, set, unset)
    kit.audit(caller, TIP, tipId, {field: 'published', oldValue: true, newValue: false, targetUserId: ctx.live.owner, reason})
    if (reason) kit.tellOwner(TIP, ctx.live.owner, caller, {type: 'unpublished', target: {kind: TIP_KIND, id: tipId}, params: {reason}})
    return {id: tipId}
  }

  function onReportConfirmed({caller, live, action, note, stamp}: ReportConfirmation): {after?: () => void} {
    if (action === undefined || !isOneOf(TIP_UNPUBLISH_REASONS, action)) return {}
    const {set, unset} = unpublishFields(action, note)
    kit.update(TIP, live, {...set, unpublishedAt: stamp}, unset)
    kit.audit(caller, TIP, live.id, {field: 'published', oldValue: live.published, newValue: false, targetUserId: live.owner, reason: action})
    return {after: () => kit.tellOwner(TIP, live.owner, caller, {type: 'unpublished', target: {kind: TIP_KIND, id: live.id}, params: {reason: action}})}
  }

  const adapter: MockFeedbackAdapter = {
    module: TIP,
    targetKind: TIP_KIND,
    reasons: TIP_REPORT_REASONS,
    relatedReasons: [],
    suggestible: {},
    staffOnly: true,
    onePerPerson: true,
    confirmActions: TIP_UNPUBLISH_REASONS,
    confirmsWithoutTarget: true,
    context,
    removed: (ctx) => !ctx.live || ctx.live.published !== true,
    inspectTarget: () => undefined,
    // Only a published tip, and never its author.
    mayFile: (live: Row, {owned}) => live.published === true && !owned,
    isPublic: (live) => live.published === true,
    exists: () => false,
    labelOf: (row) => String(row.title ?? row.id ?? ''),
    noChange: (live) => live.published !== true,
    cleanValue: () => undefined,
    readValue: () => null,
    onReportConfirmed,
    applySuggestion: () => ({}),
  }

  return {adapter, operations: {unpublishTip}}
}
