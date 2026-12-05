import {trackEvent} from '@/plugins/sentry'
import {useData} from '@/composables/useData'
import {FEEDBACK_AUTH} from '@/modules/feedback/feedbackOutcome'
import type {TargetFeedback} from '@/modules/feedback/composables/useTargetFeedback'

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
