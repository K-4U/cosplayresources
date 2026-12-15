import {feedbackOutcomeOf, type FeedbackOutcome} from '@/modules/feedback/feedbackOutcome'
import type {TipUnpublishReason} from '../tipFeedbackOptions'

/** Takes a tip offline with a reason (moderators) or without one (its owner): the `feedback` Lambda writes the banner. */
export async function unpublishTipWithReason(
    client: {mutations?: Record<string, any>},
    tipId: string,
    reason?: TipUnpublishReason,
    note?: string,
): Promise<FeedbackOutcome> {
    const result = await client.mutations?.unpublishTip({tipId, reason, note: note?.trim() || undefined})
    return feedbackOutcomeOf(result ?? {})
}
