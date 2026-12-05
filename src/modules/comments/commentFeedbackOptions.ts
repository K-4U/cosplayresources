import {COMMENT_PARENTS, type CommentParentField} from './notificationRequests'

/**
 * What a comment can be reported for, and what a moderator can do to a reported one. PURE TypeScript: the `feedback`
 * Lambda's comment adapter, the frontend target (`feedback.ts`) and the e2e mock import this one file, so the three cannot
 * drift (like `src/modules/tips/tipFeedbackOptions.ts`). The words live under `comments.feedback.*`.
 */

/** Why a comment is reported, in the order they are offered. */
export const COMMENT_REPORT_REASONS = ['spam', 'harassment', 'inappropriate', 'personal_info', 'other'] as const
export type CommentReportReason = typeof COMMENT_REPORT_REASONS[number]

/**
 * What confirming a report can do to the comment besides recording the decision: remove it (the same soft delete as a
 * moderator's delete) or replace its text (a moderator's edit, marked as such). Confirming with neither only records
 * the decision.
 */
export const COMMENT_CONFIRM_ACTIONS = ['delete', 'edit'] as const
export type CommentConfirmAction = typeof COMMENT_CONFIRM_ACTIONS[number]
/** The actions that come with a text (the replacement). The Lambda refuses them without one. */
export const COMMENT_TEXT_ACTIONS: readonly CommentConfirmAction[] = ['edit']

/** The page a comment sits on: its route segment and id, from whichever of `storeId` / `tipId` / `newsItemId` is set. */
export function commentParentOf(comment: Partial<Record<CommentParentField, unknown>>): {kind: string; id: string} | undefined {
  for (const field of Object.keys(COMMENT_PARENTS) as CommentParentField[]) {
    const id = comment[field]
    if (typeof id === 'string' && id) return {kind: COMMENT_PARENTS[field].kind, id}
  }
  return undefined
}

/** Where a comment lives: its page, scrolled to it (`#comment-<id>`). */
export const commentPath = (comment: Partial<Record<CommentParentField, unknown>> & {id: string}): string | undefined => {
  const parent = commentParentOf(comment)
  return parent ? `/${parent.kind}/${parent.id}#comment-${comment.id}` : undefined
}
