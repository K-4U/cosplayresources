import {isOneOf} from '../../modules/feedback/core'
import {COMMENT_CONFIRM_ACTIONS, COMMENT_REPORT_REASONS, COMMENT_TEXT_ACTIONS, commentParentOf} from '../../modules/comments/commentFeedbackOptions'
import {moderatorEdit, originalTextOf, softDelete} from './commentModeration'
import type {FeedbackToolkit, MockFeedbackAdapter, ReportConfirmation, Row, TargetContext} from './feedback'

/**
 * The comments' adapter of the mock feedback core (the mirror of the Lambda's `amplify/modules/comments/feedback-target.ts`):
 * reports only, decided by staff only, one open report per person, never on your own comment. Confirming either only records the
 * decision, removes the comment (the soft delete of a moderator's own button) or replaces its text (marked
 * `editedByModeratorAt`, the original in the audit row). The author is told what was done, never that it was reported.
 */

const COMMENT = 'Comment'

export function createCommentAdapter(kit: FeedbackToolkit): {adapter: MockFeedbackAdapter} {
  const {find} = kit

  /** The Comment row, a removed one too: a report on a removed comment stays decidable (see `removed`). */
  function context(commentId: string, sub: string): TargetContext {
    const row = find(COMMENT, commentId)
    return {row, live: row, owned: Boolean(sub) && row?.owner === sub}
  }

  function toAuthor(live: Row, caller: ReportConfirmation['caller'], type: 'removedByModerator' | 'editedByModerator', owner: string | undefined) {
    const parent = commentParentOf(live)
    if (!parent) return
    kit.tellOwner(COMMENT, owner, caller, {type, target: parent, params: {commentId: live.id}})
  }

  function onReportConfirmed({caller, live, report, action, text, note, stamp}: ReportConfirmation): {after?: () => void} {
    if (action === undefined || !isOneOf(COMMENT_CONFIRM_ACTIONS, action)) return {}
    const reason = note || String(report.reason ?? '') || undefined
    // The author is gone from the row once it is removed: remember who to tell.
    const owner = live.owner as string | undefined
    const audit = action === 'delete'
      ? softDelete(kit.env.newId, caller, live, stamp, reason).audit
      : text ? moderatorEdit(kit.env.newId, caller, live, text, stamp, reason).audit : undefined
    if (!audit) return {}
    kit.rows('AuditLog').push(audit)
    kit.env.changed('AuditLog', 'create', audit)
    kit.env.changed(COMMENT, 'update', live)
    return {after: () => toAuthor(live, caller, action === 'delete' ? 'removedByModerator' : 'editedByModerator', owner)}
  }

  const adapter: MockFeedbackAdapter = {
    module: COMMENT,
    targetKind: 'comment',
    reasons: COMMENT_REPORT_REASONS,
    relatedReasons: [],
    suggestible: {},
    staffOnly: true,
    onePerPerson: true,
    confirmActions: COMMENT_CONFIRM_ACTIONS,
    textActions: COMMENT_TEXT_ACTIONS,
    confirmsWithoutTarget: true,
    context,
    removed: (ctx) => !ctx.live || ctx.live.deleted === true,
    // What staff read: what the comment says, or (removed) what it said, from the audit row of its removal.
    inspectTarget: (commentId, ctx) => {
      if (!ctx.live) return undefined
      const text = ctx.live.deleted === true ? originalTextOf(kit.rows('AuditLog'), commentId) : ctx.live.content
      return typeof text === 'string' && text ? {text} : undefined
    },
    // Never the author's own comment, and nothing about one that is already removed.
    mayFile: (live: Row, {owned}) => live.deleted !== true && !owned,
    isPublic: (live) => live.deleted !== true,
    exists: () => false,
    labelOf: (row) => String(row.content ?? row.id ?? ''),
    noChange: (live) => live.deleted === true,
    cleanValue: () => undefined,
    readValue: () => null,
    onReportConfirmed,
    applySuggestion: () => ({}),
  }

  return {adapter}
}
