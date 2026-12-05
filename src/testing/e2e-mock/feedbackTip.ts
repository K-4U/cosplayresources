import {isOneOf} from '../../modules/feedback/core'
import {TIP_REPORT_REASONS, TIP_UNPUBLISH_REASONS} from '../../modules/tips/tipFeedbackOptions'
import type {FeedbackToolkit, MockFeedbackAdapter, ReportConfirmation, Row, TargetContext} from './feedback'

/**
 * The tips' adapter of the mock feedback core (the mirror of the Lambda's `amplify/modules/tips/feedback-target.ts`): reports
 * only, decided by staff only, one open report per person; confirming either only records the decision or takes the tip
 * offline with a reason (`published` false, `unpublishedReason`, an audit row, the author told).
 */

const TIP = 'Tip'
const TIP_KIND = 'tip'

export function createTipAdapter(kit: FeedbackToolkit): {adapter: MockFeedbackAdapter} {
  const {find} = kit

  /** The Tip row unless it was deleted; an unpublished tip stays (its reports can still be decided). */
  function context(tipId: string, sub: string): TargetContext {
    const row = find(TIP, tipId)
    const live = row && !row.deletedAt ? row : undefined
    return {row, live, owned: Boolean(sub) && live?.owner === sub}
  }

  function onReportConfirmed({caller, live, action, stamp}: ReportConfirmation): {after?: () => void} {
    if (action === undefined || !isOneOf(TIP_UNPUBLISH_REASONS, action)) return {}
    kit.update(TIP, live, {published: false, unpublishedReason: action, unpublishedAt: stamp, updatedAt: kit.iso()})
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

  return {adapter}
}
