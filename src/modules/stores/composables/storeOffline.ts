import {trackEvent} from '@/plugins/sentry'
import {useData} from '@/composables/useData'
import {FEEDBACK_AUTH, feedbackOutcomeOf, type FeedbackOutcome} from '@/modules/feedback/feedbackOutcome'
import type {TargetFeedback} from '@/modules/feedback/composables/useTargetFeedback'
import type {UnpublishReason} from '../storeOptions'

/**
 * "Reopen the store" (its owner or a moderator): marks a closed store as open again. A store-only operation of the
 * `feedback` Lambda; it runs through the page's feedback object so the lists and the page read themselves again.
 */
export function useStoreReopen(feedback: TargetFeedback) {
    const client = useData()
    return (storeId: string) => feedback.mutate(
        () => client.mutations.reopenStore({storeId}, FEEDBACK_AUTH),
        outcome => trackEvent('store_reopened', {outcome: outcome.ok ? 'sent' : outcome.error.toLowerCase()}),
        true,
    )
}

/** Takes a store offline with a reason (moderators) or without one (its owner): the `feedback` Lambda writes the banner. */
export async function unpublishStoreWithReason(
    client: {mutations?: Record<string, any>},
    storeId: string,
    reason?: UnpublishReason,
    note?: string,
): Promise<FeedbackOutcome> {
    const result = await client.mutations?.unpublishStore({storeId, reason, note: note?.trim() || undefined}, FEEDBACK_AUTH)
    return feedbackOutcomeOf(result ?? {})
}
