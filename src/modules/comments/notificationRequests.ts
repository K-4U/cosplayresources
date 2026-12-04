import type {NotificationRequest} from '../notifications/registry'

/**
 * Who hears about a new comment. PURE TypeScript: the comment-notifier Lambda and the e2e mock both call it, so the
 * rules live in one place.
 *
 * - A reply notifies the author of the comment it answers (`replyToYours`).
 * - Any comment notifies the owner of the page it sits on (`commentOnOwn`), unless that person already gets the reply
 *   notification (one comment, one notification per person).
 * - The commenter is never notified about their own comment.
 * - The params carry ids only (the comment, and the comment a reply answers); the app fetches the title of the page and
 *   the first words of the comments when it shows the notification (Q35 of the notification brainstorm).
 */

/** The three kinds of page a comment can sit on: the route segment and the word the sentence uses. */
export const COMMENT_PARENTS = {
  storeId: {kind: 'stores', where: 'store'},
  tipId: {kind: 'tips', where: 'tip'},
  newsItemId: {kind: 'news', where: 'news'},
} as const

export type CommentParentField = keyof typeof COMMENT_PARENTS

export interface NewComment {
  id: string
  /** Cognito sub of the author. */
  author: string
  /** Which of `storeId` / `tipId` / `newsItemId` is set, and its value. */
  parentField: CommentParentField
  parentId: string
  /** `owner` of the store / tip / news item. */
  contentOwner?: string
  /** `owner` of the comment this one replies to (only for a reply). */
  repliedToOwner?: string
  /** Id of the comment this one replies to (only for a reply): the app fetches its words when it shows the notification. */
  repliedToId?: string
}

export function commentNotificationRequests(comment: NewComment): NotificationRequest[] {
  const {kind, where} = COMMENT_PARENTS[comment.parentField]
  const common = {
    module: 'Comment',
    actor: comment.author,
    target: {kind, id: comment.parentId},
  } as const
  // One comment tells a person once, even when the stream hands the record over twice.
  const dedupeKey = (type: string, to: string) => `Comment#${comment.id}#${type}#${to}`

  const requests: NotificationRequest[] = []
  const replyTo = comment.repliedToOwner && comment.repliedToOwner !== comment.author ? comment.repliedToOwner : undefined
  if (replyTo) requests.push({
    ...common, type: 'replyToYours', to: replyTo, dedupeKey: dedupeKey('replyToYours', replyTo),
    params: {where, commentId: comment.id, ...(comment.repliedToId ? {repliedToId: comment.repliedToId} : {})},
  })
  const owner = comment.contentOwner && comment.contentOwner !== comment.author && comment.contentOwner !== replyTo
    ? comment.contentOwner
    : undefined
  if (owner) requests.push({
    ...common, type: 'commentOnOwn', to: owner, dedupeKey: dedupeKey('commentOnOwn', owner),
    params: {where, commentId: comment.id},
  })
  return requests
}
