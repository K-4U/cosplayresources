import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import {REPORTS_ONLY} from '@/modules/feedback/reportsOnly'
import type {FeedbackQueue, FeedbackTarget} from '@/modules/feedback/types'
import {listAll} from '@/utils/listAll'
import {isPublished} from '@/drafts/published'
import {TIP_REPORT_REASONS, TIP_UNPUBLISH_REASONS} from './tipFeedbackOptions'

type TipEntity = Pick<Schema['Tip']['type'], 'id' | 'title' | 'owner' | 'published'>

/** Only the names and the owner of every tip: what a row in the moderators' queue needs (the text of a tip is never loaded). */
const TIP_QUEUE: FeedbackQueue = {
    async load() {
        const client = useData()
        const tips = await listAll<TipEntity>(token => (client.models.Tip as any).list({
            selectionSet: ['id', 'title', 'owner', 'published'], nextToken: token ?? undefined, limit: 1000, authMode: 'userPool',
        }))
        if (tips.errors.length) throw new Error(tips.errors[0]?.message ?? 'Tip.list failed')
        return {entities: new Map(tips.items.map(tip => [tip.id, tip]))}
    },
}

/**
 * What a tip is reported for (`AppModule.feedbackTarget`): reports only, no suggested edits. Only Moderators and Admins decide
 * a report, and the author cannot report their own tip. The reasons come from `tipFeedbackOptions.ts`, the same file the
 * `feedback` Lambda's tip adapter reads. Its words live under `tips.feedback.*`.
 */
export const TIP_FEEDBACK_TARGET = {
    ...REPORTS_ONLY,
    textKey: 'tips',
    eventPrefix: 'tip',
    reasons: TIP_REPORT_REASONS,
    // Confirming either only records the decision (the author was contacted outside the system) or takes the tip offline for a reason.
    confirm: {
        options: TIP_UNPUBLISH_REASONS.map(value => ({value})),
        allowNone: true,
        labelGroup: 'unpublishReasons',
    },
    staffOnly: true,
    // Only a published tip is reported, and never by its author.
    canReport: (tip, {isOwner}) => isPublished(tip) && !isOwner,
    labelOf: tip => tip.title ?? '',
    routeOf: id => `/tips/${id}`,
    queue: TIP_QUEUE,
} satisfies FeedbackTarget<TipEntity>
