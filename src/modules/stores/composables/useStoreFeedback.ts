import {computed, ref, toValue, type MaybeRefOrGetter} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import {captureHandledError, trackEvent} from '@/plugins/sentry'
import {listAll} from '@/utils/listAll'
import {useAuth} from '@/modules/users/composables/useAuth'
import type {ReportReason, SuggestibleField, SuggestionValue, UnpublishReason} from '../storeFeedback'
import {FEEDBACK_AUTH, feedbackOutcomeOf, unpublishStoreWithReason, type FeedbackError, type FeedbackOutcome} from '../feedbackOutcome'

export type StoreReportRecord = Schema['StoreReport']['type']
export type StoreSuggestionRecord = Schema['StoreSuggestion']['type']
/** One open report or suggestion as the store's owner and the moderators see it (`outdated`: the live value moved on). */
export type StoreFeedbackItem = Schema['StoreFeedbackItem']['type']

export {feedbackOutcomeOf, unpublishStoreWithReason, type FeedbackError, type FeedbackOutcome}

const AUTH = FEEDBACK_AUTH

/** The sentence for a refused outcome, in the person's language. */
export function useFeedbackErrorText() {
    const {t} = useI18n()
    return (outcome: Extract<FeedbackOutcome, {ok: false}>) => t(`stores.feedback.errors.${outcome.error}`, {seconds: outcome.retryAfter ?? 60})
}

/** The value of a suggestion (`proposedValue` / `baseValue` travel as JSON strings) as the value itself. */
export function parseFeedbackValue(raw: unknown): SuggestionValue {
    if (typeof raw !== 'string') return (raw ?? null) as SuggestionValue
    try {
        return JSON.parse(raw) as SuggestionValue
    } catch {
        return raw
    }
}

export interface StoreFeedbackOptions {
    /** The store's owner or a moderator: they also load the open items of this store and may decide them. */
    canDecide: MaybeRefOrGetter<boolean>
    /** The store row changed (a suggestion went live, the store closed or reopened, it went offline): read it again. */
    onChanged?: () => unknown
}

/**
 * Reports and suggested edits on ONE store: what the signed-in person sent (with the answer), what is waiting for the
 * owner or a moderator, and the actions. Every write is a mutation of the `store-reports` Lambda, which decides what
 * the caller may do. Spec: brainstorms/2026-12-04-store-reports-and-suggestions-spec.md.
 */
export function useStoreFeedback(storeId: MaybeRefOrGetter<string | null | undefined>, options: StoreFeedbackOptions) {
    const client = useData()
    const {user} = useAuth()

    const reports = ref<StoreReportRecord[]>([])
    const suggestions = ref<StoreSuggestionRecord[]>([])
    const open = ref<StoreFeedbackItem[]>([])
    const loading = ref(false)
    const loadFailed = ref(false)

    /** Only the person's own rows: a moderator's raw list holds everybody's. */
    const myReports = computed(() => reports.value.filter(row => row.owner === user.value?.userId))
    const mySuggestions = computed(() => suggestions.value.filter(row => row.owner === user.value?.userId))
    const waitingCount = computed(() => open.value.length)

    async function load() {
        const id = toValue(storeId)
        if (!id || !user.value) {
            reports.value = []
            suggestions.value = []
            open.value = []
            return
        }
        loading.value = true
        loadFailed.value = false
        try {
            const [own, own2, items] = await Promise.all([
                listAll<StoreReportRecord>(token => (client.models.StoreReport as any).listStoreReportByStoreId({storeId: id}, {nextToken: token ?? undefined, ...AUTH})),
                listAll<StoreSuggestionRecord>(token => (client.models.StoreSuggestion as any).listStoreSuggestionByStoreId({storeId: id}, {nextToken: token ?? undefined, ...AUTH})),
                toValue(options.canDecide) ? client.queries.storeFeedback({storeId: id}, AUTH) : Promise.resolve(null),
            ])
            reports.value = own.items
            suggestions.value = own2.items
            open.value = (items?.data ?? []) as StoreFeedbackItem[]
            loadFailed.value = own.errors.length > 0 || own2.errors.length > 0 || Boolean(items?.errors?.length)
        } catch (error) {
            loadFailed.value = true
            captureHandledError(error, {context: 'useStoreFeedback.load'})
        } finally {
            loading.value = false
        }
    }

    const outcomeOfMutation = async (run: () => Promise<any>, track: (outcome: FeedbackOutcome) => void, changesStore = false) => {
        const outcome = feedbackOutcomeOf(await run())
        track(outcome)
        if (outcome.ok || outcome.error === 'ALREADY_DECIDED') {
            await load()
            if (outcome.ok && changesStore) await options.onChanged?.()
        }
        return outcome
    }

    const label = (outcome: FeedbackOutcome) => outcome.ok ? 'sent' : outcome.error.toLowerCase()

    /** Report the store: closed, duplicate (name which), scam, website no longer works, other. */
    function report(reason: ReportReason, note?: string, duplicateOfStoreId?: string) {
        const id = toValue(storeId)
        if (!id) return Promise.resolve<FeedbackOutcome>({ok: false, error: 'FAILED'})
        return outcomeOfMutation(
            () => client.mutations.reportStore({storeId: id, reason, note: note?.trim() || undefined, duplicateOfStoreId}, AUTH),
            outcome => trackEvent('store_reported', {reason, outcome: label(outcome)}),
        )
    }

    /** Suggest the new value of ONE field (a JSON string on the wire). */
    function suggest(field: SuggestibleField, value: SuggestionValue, note?: string) {
        const id = toValue(storeId)
        if (!id) return Promise.resolve<FeedbackOutcome>({ok: false, error: 'FAILED'})
        return outcomeOfMutation(
            () => client.mutations.suggestStoreEdit({storeId: id, field, proposedValue: JSON.stringify(value), note: note?.trim() || undefined}, AUTH),
            outcome => trackEvent('store_edit_suggested', {field, outcome: label(outcome)}),
        )
    }

    /** Confirm or dismiss a report. A confirmed duplicate / scam takes the store offline with `unpublishReason`. */
    function decideReport(id: string, decision: 'confirm' | 'dismiss', note?: string, unpublishReason?: UnpublishReason, kind?: string) {
        return outcomeOfMutation(
            () => client.mutations.decideReport({id, decision, note: note?.trim() || undefined, unpublishReason}, AUTH),
            outcome => trackEvent('store_feedback_decided', {kind: 'report', reason: kind ?? 'unknown', decision, outcome: label(outcome)}),
            decision === 'confirm',
        )
    }

    function decideSuggestion(id: string, decision: 'accept' | 'decline', declineReason?: string, field?: string) {
        return outcomeOfMutation(
            () => client.mutations.decideSuggestion({id, decision, declineReason}, AUTH),
            outcome => trackEvent('store_feedback_decided', {kind: 'suggestion', reason: field ?? 'unknown', decision, outcome: label(outcome)}),
            decision === 'accept',
        )
    }

    /** Marks a closed store as open again (the owner or a moderator). */
    function reopen() {
        const id = toValue(storeId)
        if (!id) return Promise.resolve<FeedbackOutcome>({ok: false, error: 'FAILED'})
        return outcomeOfMutation(
            () => client.mutations.reopenStore({storeId: id}, AUTH),
            outcome => trackEvent('store_reopened', {outcome: label(outcome)}),
            true,
        )
    }

    /** The author clears their own report or suggestion from the page. */
    async function dismiss(kind: 'report' | 'suggestion', id: string): Promise<boolean> {
        const result = await client.mutations.dismissFeedback({id, kind}, AUTH)
        const ok = !result.errors?.length && result.data === true
        if (ok) await load()
        return ok
    }

    return {
        reports, suggestions, myReports, mySuggestions, open, waitingCount, loading, loadFailed,
        load, report, suggest, decideReport, decideSuggestion, reopen, dismiss,
    }
}

/** Everything `useStoreFeedback` hands out: the detail page owns one, its cards and dialogs read from it. */
export type StoreFeedback = ReturnType<typeof useStoreFeedback>
