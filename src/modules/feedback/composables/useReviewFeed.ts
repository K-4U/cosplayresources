import {ref} from 'vue'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'
import {FEEDBACK_AUTH, feedbackOutcomeOf, type FeedbackOutcome} from '../feedbackOutcome'
import type {FeedbackItem} from '../types'

const AUTH = FEEDBACK_AUTH

export interface ReviewFeedOptions {
    /**
     * Reads everything the page shows again after a decision that went through (or that somebody else made first). The
     * moderators' queue passes its own `load`: it lists more than the reports. Default: this feed reads itself again.
     */
    reload?: () => Promise<unknown>
}

/**
 * Every OPEN report and suggested edit of ONE module, for the moderators' queue (the `reviewQueue` query), and the
 * decisions on them. The queue page of a module merges these rows with whatever else its moderators review.
 */
export function useReviewFeed(module: string, options: ReviewFeedOptions = {}) {
    const client = useData()
    const items = ref<FeedbackItem[]>([])
    const loading = ref(false)
    const failed = ref(false)

    async function load() {
        loading.value = true
        failed.value = false
        try {
            const queue = await client.queries.reviewQueue({targetModule: module}, AUTH)
            items.value = (queue.data ?? []) as FeedbackItem[]
            failed.value = Boolean(queue.errors?.length)
        } catch (error) {
            failed.value = true
            captureHandledError(error, {context: 'useReviewFeed.load'})
        } finally {
            loading.value = false
        }
    }

    const reload = () => (options.reload ?? load)()

    /** An accepted decision, or "somebody else already decided", changes what is waiting: read it again. */
    async function afterDecision(outcome: FeedbackOutcome) {
        if (outcome.ok || outcome.error === 'ALREADY_DECIDED') await reload()
        return outcome
    }

    async function decideReport(id: string, decision: 'confirm' | 'dismiss', note?: string, unpublishReason?: string) {
        return afterDecision(feedbackOutcomeOf(await client.mutations.decideReport({id, decision, note: note?.trim() || undefined, unpublishReason}, AUTH)))
    }

    async function decideSuggestion(id: string, decision: 'accept' | 'decline', declineReason?: string) {
        return afterDecision(feedbackOutcomeOf(await client.mutations.decideSuggestion({id, decision, declineReason}, AUTH)))
    }

    return {items, loading, failed, load, decideReport, decideSuggestion}
}
