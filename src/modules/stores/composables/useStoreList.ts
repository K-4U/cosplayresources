import {unref, type ComputedRef, type Ref} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import {useResourceList, type ResourceListLoadDone} from '@/composables/useResourceList'

export type StoreListRecord = Schema['Store']['type'] & {
    tagIds?: string[] | null
    priceRange?: string | null
    shippingTime?: string | null
    shipFrom?: string | null
}

export type StoreListFilterRef = Ref<Record<string, any>> | ComputedRef<Record<string, any>>
export type StoreListLoadDone = ResourceListLoadDone

/**
 * Infinite-scroll store list state.
 * Watches external filter payload and resets pagination whenever the payload changes.
 */
export function useStoreList(filterPayload: StoreListFilterRef): {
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
