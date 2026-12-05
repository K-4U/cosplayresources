import {feedbackNotificationTypes} from '../feedback/notificationTypes'
import {defineNotifications} from '../notifications/declarations'

/**
 * What the Comments module notifies about (producer: the comment-notifier Lambda, fed by the Comment table stream).
 * PURE TypeScript, see `src/modules/notifications/declarations.ts`. The module key is the `CommentModule` key ('Comment').
 *
 * The target is the page the comment sits on: `kind` is its route segment (`stores`, `tips` or `news`), `id` the item.
 * `where` names it for the sentence (`store`, `tip`, `news`), `commentId` is the `#comment-<id>` anchor, `repliedToId` the comment
 * a reply answers. Ids only: the title and the first words are fetched when the notification is shown (always current,
 * a deleted comment shows as deleted).
 *
 * Reports on a comment (`src/modules/comments/feedback.ts`): only staff decide them and the author is not told one was
 * filed, so just the staff alert and the answer to the reporter are declared (the reporter's link goes through
 * `/comments/<id>`, which finds the page the comment sits on), plus what the author is told when a moderator acts on
 * their comment: `removedByModerator` and `editedByModerator` (the page it sits on, `commentId`, never what it said).
 */
const linkToComment = (
  target: { readonly kind: string; readonly id: string },
  params: Readonly<Record<string, string | number | boolean>>,
) => `/${target.kind}/${target.id}${typeof params.commentId === 'string' ? `#comment-${params.commentId}` : ''}`

const {reportReceived, suggestionReceived, suggestionFiled, suggestionDecided, ...feedbackTypes} =
  feedbackNotificationTypes({targetLink: (id) => `/comments/${id}`, reviewLink: '/admin/feedback'})

export default defineNotifications({
  module: 'Comment',
  types: {
    ...feedbackTypes,
    // A moderator removed your comment / replaced its text after a report. Always on.
    removedByModerator: {
      category: 'outcome',
      audience: 'user',
      mutable: false,
      params: {commentId: 'string'},
      link: linkToComment,
    },
    editedByModerator: {
      category: 'outcome',
      audience: 'user',
      mutable: false,
      params: {commentId: 'string'},
      link: linkToComment,
    },
    // Someone commented on a store, tip or news item of yours.
    commentOnOwn: {
      category: 'engagement',
      audience: 'user',
      mutable: true,
      params: {where: 'string', commentId: 'string'},
      link: linkToComment,
    },
    // Someone replied to a comment of yours.
    replyToYours: {
      category: 'engagement',
      audience: 'user',
      mutable: true,
      params: {where: 'string', commentId: 'string', repliedToId: 'string?'},
      link: linkToComment,
    },
  },
})
