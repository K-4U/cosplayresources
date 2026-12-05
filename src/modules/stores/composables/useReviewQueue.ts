import {computed, ref} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'
import {listAll} from '@/utils/listAll'
import type {LocationFlagRecord, LocationRecord, LocationSuggestionRecord} from './useStoreLocations'
import type {StoreTagRecord} from './useStoreTagCategories'
import {feedbackOutcomeOf, type FeedbackOutcome, type StoreFeedbackItem} from './useStoreFeedback'
import type {UnpublishReason} from '../storeFeedback'

const AUTH = {authMode: 'userPool'} as const

export type RejectReason = 'duplicate' | 'not_a_shop' | 'wrong_address' | 'other'

/** The four things a moderator can have waiting. */
export type ReviewKind = 'shopSuggestion' | 'shopFlag' | 'storeReport' | 'storeSuggestion'
export const REVIEW_KINDS: readonly ReviewKind[] = ['shopSuggestion', 'shopFlag', 'storeReport', 'storeSuggestion']

/** One row of the mixed list: what it is, when it was made, and the row itself. */
export type ReviewEntry =
    | {kind: 'shopSuggestion'; id: string; storeId: string; createdAt: string; item: LocationSuggestionRecord}
    | {kind: 'shopFlag'; id: string; storeId: string; createdAt: string; item: LocationFlagRecord}
    | {kind: 'storeReport'; id: string; storeId: string; createdAt: string; item: StoreFeedbackItem}
    | {kind: 'storeSuggestion'; id: string; storeId: string; createdAt: string; item: StoreFeedbackItem}

/**
 * The moderators' ONE queue (spec section 4): shop suggestions and shop reports (the `store-locations` Lambda) next to
 * store reports and suggested edits (the `store-reports` Lambda), oldest first, with a filter on the kind.
 */
export function useReviewQueue() {
    const client = useData()
    const suggestions = ref<LocationSuggestionRecord[]>([])
    const flags = ref<LocationFlagRecord[]>([])
    const locations = ref(new Map<string, LocationRecord>())
    /** Every store by id: the rows give the names, and a suggested edit is shown against the live row. */
    const stores = ref(new Map<string, StoreRecord>())
    const tags = ref<StoreTagRecord[]>([])
    const feedback = ref<StoreFeedbackItem[]>([])
    const loading = ref(false)
    const failed = ref(false)
    /** The kinds the list is narrowed to; empty shows everything. */
    const kinds = ref<ReviewKind[]>([])

    const storeNames = computed(() => new Map([...stores.value].map(([id, row]) => [id, row.name ?? ''])))

    const entries = computed<ReviewEntry[]>(() => [
        ...suggestions.value.map((item): ReviewEntry => ({kind: 'shopSuggestion', id: item.id, storeId: item.storeId, createdAt: item.createdAt, item})),
        ...flags.value.map((item): ReviewEntry => ({kind: 'shopFlag', id: item.id, storeId: item.storeId, createdAt: item.createdAt, item})),
        ...feedback.value.map((item): ReviewEntry => ({
            kind: item.kind === 'report' ? 'storeReport' : 'storeSuggestion', id: item.id, storeId: item.storeId, createdAt: item.createdAt ?? '', item,
        } as ReviewEntry)),
    ].sort((a, b) => a.createdAt.localeCompare(b.createdAt)))

    const visible = computed(() => kinds.value.length ? entries.value.filter(entry => kinds.value.includes(entry.kind)) : entries.value)
    const countOf = (kind: ReviewKind) => entries.value.filter(entry => entry.kind === kind).length
    /** Everything waiting: the one number on the admin card. */
    const pendingCount = computed(() => entries.value.length)

    async function load() {
        loading.value = true
        failed.value = false
        try {
            const [sug, flg, locs, storeRows, tagRows, queue] = await Promise.all([
                listAll<LocationSuggestionRecord>(token => (client.models.LocationSuggestion as any).list({filter: {status: {eq: 'pending'}}, nextToken: token ?? undefined, ...AUTH})),
                listAll<LocationFlagRecord>(token => (client.models.LocationFlag as any).list({filter: {status: {eq: 'open'}}, nextToken: token ?? undefined, ...AUTH})),
                listAll<LocationRecord>(token => client.models.Location.list({nextToken: token ?? undefined, limit: 1000}) as any),
                listAll<StoreRecord>(token => client.models.Store.list({nextToken: token ?? undefined, limit: 1000}) as any),
                listAll<StoreTagRecord>(token => client.models.StoreTag.list({nextToken: token ?? undefined, limit: 1000}) as any),
                client.queries.reviewQueue(AUTH),
            ])
            suggestions.value = sug.items
            flags.value = flg.items
            locations.value = new Map(locs.items.map(row => [row.id, row]))
            stores.value = new Map(storeRows.items.map(row => [row.id, row]))
            tags.value = tagRows.items
            feedback.value = (queue.data ?? []) as StoreFeedbackItem[]
            failed.value = Boolean(queue.errors?.length)
        } catch (error) {
            failed.value = true
            captureHandledError(error, {context: 'useReviewQueue.load'})
        } finally {
            loading.value = false
        }
    }

    const refreshAfter = async <T extends boolean | FeedbackOutcome>(result: T): Promise<T> => {
        if (result === true || (typeof result === 'object' && result.ok)) await load()
        return result
    }

    async function decideShop(id: string, decision: 'approve' | 'reject', reason?: RejectReason, note?: string) {
        const result = await client.mutations.reviewLocation({id, decision, reason, note: note?.trim() || undefined}, AUTH)
        return refreshAfter(!result.errors?.length && result.data !== false)
    }

    async function resolveFlag(id: string, outcome: 'dismissed' | 'removed') {
        const result = await client.mutations.resolveFlag({id, outcome}, AUTH)
        return refreshAfter(!result.errors?.length && result.data !== false)
    }

    async function decideReport(id: string, decision: 'confirm' | 'dismiss', note?: string, unpublishReason?: UnpublishReason) {
        const outcome = feedbackOutcomeOf(await client.mutations.decideReport({id, decision, note: note?.trim() || undefined, unpublishReason}, AUTH))
        if (!outcome.ok && outcome.error === 'ALREADY_DECIDED') await load()
        return refreshAfter(outcome)
    }

    async function decideSuggestion(id: string, decision: 'accept' | 'decline', declineReason?: string) {
        const outcome = feedbackOutcomeOf(await client.mutations.decideSuggestion({id, decision, declineReason}, AUTH))
        if (!outcome.ok && outcome.error === 'ALREADY_DECIDED') await load()
        return refreshAfter(outcome)
    }

    return {
        suggestions, flags, locations, stores, storeNames, tags, feedback, entries, visible, kinds, loading, failed, pendingCount, countOf,
        load, decideShop, resolveFlag, decideReport, decideSuggestion,
    }
}

export type StoreRecord = Schema['Store']['type']
