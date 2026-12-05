import {FEEDBACK_AUTH, feedbackOutcomeOf, type FeedbackOutcome} from '@/modules/feedback/feedbackOutcome'
import type {UnpublishReason} from './storeFeedback'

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
