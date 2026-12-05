import {computed, ref, toValue, watch, type ComputedRef, type MaybeRefOrGetter} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import {PUBLISHED_FILTER} from '@/drafts/published'
import {captureHandledError} from '@/plugins/sentry'
import {isClosedStore} from '@/modules/stores/utils/storeClosed'

type Store = Schema['Store']['type']
type StoreTag = Schema['StoreTag']['type']

export interface AlternativeStore {
    store: Store
    /** Names of the materials this store shares with the one being viewed. */
    sharedMaterials: string[]
}

/**
 * Other stores that sell some of the same materials as `store`, best overlap first.
 * `tags` are the viewed store's own materials (the shared ones are always a subset of them, so their names suffice).
 */
export function useAlternativeStores(
    store: MaybeRefOrGetter<Store | null>,
    tags: MaybeRefOrGetter<StoreTag[]>,
    limit = 3,
): { alternatives: ComputedRef<AlternativeStore[]> } {
    const client = useData()
    const candidates = ref<Store[]>([])

    watch(() => toValue(store)?.id, async () => {
        const current = toValue(store)
        const tagIds = (current?.tagIds ?? []).filter((id): id is string => !!id)

        if (!current || tagIds.length === 0) {
            candidates.value = []
            return
        }

        try {
            const {data} = await client.models.Store.list({
                limit: 100,
                filter: {and: [PUBLISHED_FILTER, {or: tagIds.map(id => ({tagIds: {contains: id}}))}]} as any,
            })
            // A closed store is no alternative: nobody can buy there any more.
            candidates.value = data.filter((other: Store) => other.id !== current.id && !isClosedStore(other))
        } catch (err) {
            captureHandledError(err, {context: 'StoreView.alternatives'})
            candidates.value = []
        }
    }, {immediate: true})

    const alternatives = computed<AlternativeStore[]>(() => {
        const own = new Map(toValue(tags).map(tag => [tag.id, tag.name ?? tag.id]))

        return candidates.value
            .map(other => ({
                store: other,
                sharedMaterials: (other.tagIds ?? [])
                    .map(id => (id ? own.get(id) : undefined))
                    .filter((name): name is string => !!name),
            }))
            .filter(entry => entry.sharedMaterials.length > 0)
            .sort((a, b) => b.sharedMaterials.length - a.sharedMaterials.length || (a.store.name ?? '').localeCompare(b.store.name ?? ''))
            .slice(0, limit)
    })

    return {alternatives}
}
