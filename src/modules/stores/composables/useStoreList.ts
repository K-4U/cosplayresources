import {toValue, unref, type ComputedRef, type MaybeRefOrGetter, type Ref} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import {useResourceList, type ResourceListLoadDone} from '@/composables/useResourceList'
import {PUBLISHED_FILTER} from '@/drafts/published'

export type StoreListRecord = Schema['Store']['type'] & {
    tagIds?: string[] | null
    priceRange?: string | null
    shippingTime?: string | null
    shipFrom?: string | null
    /** Never published: comes from a Draft, so it has no detail page yet and opens in the editor. */
    draftOnly?: boolean
}

export type StoreListFilterRef = Ref<Record<string, any>> | ComputedRef<Record<string, any>>
export type StoreListLoadDone = ResourceListLoadDone

export interface UseStoreListOptions {
    /** Hide stores that were taken offline (default: true). Off for the "My Stores" quick filter, so owners still see them. */
    restrictToPublished?: MaybeRefOrGetter<boolean>
}

/**
 * Infinite-scroll store list state.
 * Watches external filter payload and resets pagination whenever the payload changes.
 */
export function useStoreList(filterPayload: StoreListFilterRef, options: UseStoreListOptions = {}): {
    stores: Ref<StoreListRecord[]>
    nextToken: Ref<string | null>
    hasMore: Ref<boolean>
    initialLoading: Ref<boolean>
    loadError: Ref<boolean>
    hasLoadedOnce: Ref<boolean>
    listKey: Ref<number>
    loadMore: ({done}: { done: StoreListLoadDone }) => Promise<void>
    loadAll: (shouldContinue?: () => boolean) => Promise<void>
    resetStoreList: () => void
} {
    const client = useData()
    const {
        items: stores,
        nextToken,
        hasMore,
        initialLoading,
        loadError,
        hasLoadedOnce,
        listKey,
        loadMore,
        loadAll,
        reset: resetStoreList,
    } = useResourceList<StoreListRecord>({
        filterPayload,
        pageSize: 12,
        fetchPage: async ({limit, nextToken}) => {
            const result = await client.models.Store.list({
                limit,
                nextToken: nextToken ?? undefined,
                filter: {
                    ...((toValue(options.restrictToPublished) ?? true) ? PUBLISHED_FILTER : {}),
                    ...unref(filterPayload),
                } as any,
            })

            return {
                data: (result.data ?? []) as StoreListRecord[],
                nextToken: result.nextToken ?? null,
            }
        },
    })

    return {
        stores,
        nextToken,
        hasMore,
        initialLoading,
        loadError,
        hasLoadedOnce,
        listKey,
        loadMore,
        loadAll,
        resetStoreList,
    }
}
