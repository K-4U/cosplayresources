import {commentPath} from '../../modules/comments/commentFeedbackOptions'
import type {Row} from './feedback'

/**
 * What a moderator (or the author) does to a comment, in the mock: the mirror of `amplify/modules/comments/comment-moderation.ts`.
 * The mock `softDeleteComment` mutation and the comment adapter of the mock feedback core both call these, so a delete through
 * a report is the same delete as the moderator's own button: the audit row (original author, original text, who, why) and the
 * anonymised comment.
 */

export interface ModerationActor {
  userId: string
  username: string
}

const auditRow = (newId: (prefix: string) => string, actor: ModerationActor, comment: Row, stamp: string, entry: Row): Row => ({
  id: newId('auditlog'),
  actorId: actor.userId,
  actorName: actor.username,
  entityType: 'Comment',
  entityId: comment.id,
  ...(comment.owner ? {targetUserId: comment.owner} : {}),
  ...(commentPath(comment as {id: string}) ? {entityPath: commentPath(comment as {id: string})} : {}),
  ...entry,
  createdAt: stamp,
  updatedAt: stamp,
})

/** The audit row and the anonymised comment; the caller pushes the row. Mutates `comment` like the Lambda's UpdateItem. */
export function softDelete(newId: (prefix: string) => string, actor: ModerationActor, comment: Row, stamp: string, reason?: string): {audit: Row} {
  const audit = auditRow(newId, actor, comment, stamp, {
    action: 'soft_delete',
    ...(comment.content ? {oldValue: comment.content} : {}),
    ...(reason ? {reason} : {}),
  })
  Object.assign(comment, {content: '', deleted: true, updatedAt: stamp})
  delete comment.owner
  delete comment.commentType
  return {audit}
}

/** A moderator's replacement of the text, marked `editedByModeratorAt`, with the original in the audit row. */
export function moderatorEdit(newId: (prefix: string) => string, actor: ModerationActor, comment: Row, text: string, stamp: string, reason?: string): {audit: Row} {
  const audit = auditRow(newId, actor, comment, stamp, {
    action: 'moderator_edit',
    field: 'content',
    ...(comment.content ? {oldValue: comment.content} : {}),
    newValue: text,
    ...(reason ? {reason} : {}),
  })
  Object.assign(comment, {content: text, editedByModeratorAt: stamp, updatedAt: stamp})
  return {audit}
}

/** What a removed comment said: the original text of its newest soft-delete audit row. */
export function originalTextOf(auditRows: Row[], commentId: string): string | undefined {
  const removal = auditRows
    .filter((row) => row.entityId === commentId && row.action === 'soft_delete' && typeof row.oldValue === 'string')
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0]
  return removal?.oldValue
}
