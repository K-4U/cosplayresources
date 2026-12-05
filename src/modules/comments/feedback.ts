import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import i18n from '@/plugins/i18n'
import {REPORTS_ONLY} from '@/modules/feedback/reportsOnly'
import type {FeedbackQueue, FeedbackTarget} from '@/modules/feedback/types'
import {listAll} from '@/utils/listAll'
import {COMMENT_CONFIRM_ACTIONS, COMMENT_REPORT_REASONS} from './commentFeedbackOptions'
import {excerptOf} from './excerpt'

type CommentEntity = Pick<Schema['Comment']['type'], 'id' | 'content' | 'owner' | 'deleted'>

/** The words a comment is named by in a queue row: its first words, or (removed) a plain "Removed comment". */
const LABEL_MAX = 80

/**
 * What the moderators' queue needs of the comments: the text and the author of every comment (no parent ids: a row links to
 * `/comments/<id>`, which finds the page). Only these four fields are read, so a long thread costs one small page per 1000.
 */
const COMMENT_QUEUE: FeedbackQueue = {
    async load() {
        const client = useData()
        const comments = await listAll<CommentEntity>(token => (client.models.Comment as any).list({
            selectionSet: ['id', 'content', 'owner', 'deleted'], nextToken: token ?? undefined, limit: 1000, authMode: 'userPool',
        }))
        if (comments.errors.length) throw new Error(comments.errors[0]?.message ?? 'Comment.list failed')
        return {entities: new Map(comments.items.map(comment => [comment.id, comment]))}
    },
}

/**
 * What a comment is reported for (`AppModule.feedbackTarget`): reports only, no suggested edits. Only Moderators and Admins
 * decide a report, and the author cannot report their own comment or one that is already removed. Confirming either only
 * records the decision, removes the comment or replaces its text. The reasons come from `commentFeedbackOptions.ts`, the same
 * file the `feedback` Lambda's comment adapter reads. Its words live under `comments.feedback.*`.
 */
export const COMMENT_FEEDBACK_TARGET = {
    ...REPORTS_ONLY,
    textKey: 'comments',
    eventPrefix: 'comment',
    reasons: COMMENT_REPORT_REASONS,
    confirm: {
        options: COMMENT_CONFIRM_ACTIONS.map(value => ({value, ...(value === 'edit' ? {input: 'text' as const} : {})})),
        allowNone: true,
        // The replacement starts as what the comment says now.
        prefillOf: comment => comment.content ?? '',
    },
    staffOnly: true,
    canReport: (comment, {isOwner}) => !comment.deleted && !isOwner,
    labelOf: comment => comment.deleted
        ? i18n.global.t('comments.feedback.removedLabel')
        : excerptOf(comment.content, LABEL_MAX) || i18n.global.t('comments.feedback.emptyLabel'),
    // `/comments/<id>` opens the page the comment sits on, scrolled to it (a comment knows its parent, a route cannot guess it).
    routeOf: id => `/comments/${id}`,
    queue: COMMENT_QUEUE,
} satisfies FeedbackTarget<CommentEntity>
