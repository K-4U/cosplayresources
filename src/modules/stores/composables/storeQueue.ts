import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import type {FeedbackQueue, FeedbackQueueEntry, FeedbackQueueResult, FeedbackQueueSource} from '@/modules/feedback/types'
import {listAll} from '@/utils/listAll'
import {SHOP_KIND_ICON} from '../utils/reviewKinds'
import ReviewShopFlagBody from '../components/review/ReviewShopFlagBody.vue'
import ReviewShopSuggestionBody from '../components/review/ReviewShopSuggestionBody.vue'
import type {LocationFlagRecord, LocationRecord, LocationSuggestionRecord} from './useStoreLocations'
import type {StoreTagRecord} from './useStoreTagCategories'

const AUTH = {authMode: 'userPool'} as const

export type RejectReason = 'duplicate' | 'not_a_shop' | 'wrong_address' | 'other'
export type StoreRecord = Schema['Store']['type']

const FAILED: FeedbackQueueResult = {ok: false, errorKey: 'stores.locations.errors.FAILED'}

/** The shop decisions answer with true / false (a refused one is `data: false` or errors). */
const answered = (result: {errors?: readonly unknown[]; data?: unknown}) => !result.errors?.length && result.data !== false
const entriesOf = <T extends {id: string; createdAt: string}>(items: T[]): FeedbackQueueEntry<T>[] =>
    items.map(item => ({id: item.id, createdAt: item.createdAt, item}))

/** Suggested shops (the `store-locations` Lambda): approve, or reject with a reason and an optional note. */
const SHOP_SUGGESTIONS: FeedbackQueueSource<LocationSuggestionRecord> = {
    kind: 'shopSuggestion',
    labelKey: 'stores.feedback.review.kinds.shopSuggestion',
    pluralKey: 'stores.feedback.review.kindsPlural.shopSuggestion',
    icon: SHOP_KIND_ICON.shopSuggestion,
    async load() {
        const client = useData()
        const result = await listAll<LocationSuggestionRecord>(token => (client.models.LocationSuggestion as any).list({filter: {status: {eq: 'pending'}}, nextToken: token ?? undefined, ...AUTH}))
        if (result.errors.length) throw new Error(result.errors[0]?.message ?? 'LocationSuggestion.list failed')
        return {entries: entriesOf(result.items)}
    },
    Row: ReviewShopSuggestionBody,
    async decide(id, action, args) {
        const client = useData()
        if (action === 'approve') {
            const result = await client.mutations.reviewLocation({id, decision: 'approve'}, AUTH)
            return answered(result) ? {ok: true, successKey: 'stores.admin.approved'} : FAILED
        }
        const [reason, note] = args as [RejectReason, string | undefined]
        const result = await client.mutations.reviewLocation({id, decision: 'reject', reason, note: note?.trim() || undefined}, AUTH)
        return answered(result) ? {ok: true, successKey: 'stores.admin.rejected'} : FAILED
    },
}

/** Reports on a shop address (the same Lambda): dismiss, or take the shop off the list. */
const SHOP_FLAGS: FeedbackQueueSource<LocationFlagRecord> = {
    kind: 'shopFlag',
    labelKey: 'stores.feedback.review.kinds.shopFlag',
    pluralKey: 'stores.feedback.review.kindsPlural.shopFlag',
    icon: SHOP_KIND_ICON.shopFlag,
    async load() {
        const client = useData()
        const [flags, locations] = await Promise.all([
            listAll<LocationFlagRecord>(token => (client.models.LocationFlag as any).list({filter: {status: {eq: 'open'}}, nextToken: token ?? undefined, ...AUTH})),
            listAll<LocationRecord>(token => client.models.Location.list({nextToken: token ?? undefined, limit: 1000}) as any),
        ])
        const errors = [...flags.errors, ...locations.errors]
        if (errors.length) throw new Error(errors[0]?.message ?? 'LocationFlag.list failed')
        return {entries: entriesOf(flags.items), context: {locations: new Map(locations.items.map(row => [row.id, row]))}}
    },
    Row: ReviewShopFlagBody,
    async decide(id, action) {
        const client = useData()
        const outcome = action === 'dismiss' ? 'dismissed' : 'removed'
        const result = await client.mutations.resolveFlag({id, outcome}, AUTH)
        return answered(result) ? {ok: true, successKey: outcome === 'dismissed' ? 'stores.admin.flagDismissed' : 'stores.admin.flagRemoved'} : FAILED
    },
}

/**
 * What the stores add to the moderators' queue (`FeedbackTarget.queue`): every store (the names, and the live value a
 * suggested edit is shown against) with the tags, and the shop sources above.
 */
export const STORE_QUEUE: FeedbackQueue = {
    async load() {
        const client = useData()
        const [stores, tags] = await Promise.all([
            listAll<StoreRecord>(token => client.models.Store.list({nextToken: token ?? undefined, limit: 1000}) as any),
            listAll<StoreTagRecord>(token => client.models.StoreTag.list({nextToken: token ?? undefined, limit: 1000}) as any),
        ])
        const errors = [...stores.errors, ...tags.errors]
        if (errors.length) throw new Error(errors[0]?.message ?? 'Store.list failed')
        return {entities: new Map(stores.items.map(row => [row.id, row])), context: {tags: tags.items}}
    },
    sources: [SHOP_SUGGESTIONS, SHOP_FLAGS],
}
