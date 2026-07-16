import {unref, type ComputedRef, type Ref} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import {useResourceList, type ResourceListLoadDone} from '@/composables/useResourceList'

export type TipListRecord = Schema['Tip']['type'] & {
    tagIds?: string[] | null
    published?: boolean | null
    skillLevel?: number | null
    timeRequired?: string | null
    budgetImpact?: string | null
    safetyWarnings?: string[] | null
}

export type TipListFilterRef = Ref<Record<string, any>> | ComputedRef<Record<string, any>>
export type TipListLoadDone = ResourceListLoadDone

/**
 * Infinite-scroll tip list state.
 * Watches external filter payload and resets pagination whenever the payload changes.
 */
export function useTipList(filterPayload: TipListFilterRef): {
    tips: Ref<TipListRecord[]>
    nextToken: Ref<string | null>
    initialLoading: Ref<boolean>
    loadError: Ref<boolean>
    hasLoadedOnce: Ref<boolean>
    listKey: Ref<number>
    loadMore: ({done}: { done: TipListLoadDone }) => Promise<void>
    resetTipList: () => void
} {
    const client = useData()
    const {
        items: tips,
        nextToken,
        initialLoading,
        loadError,
        hasLoadedOnce,
        listKey,
        loadMore,
        reset: resetTipList,
    } = useResourceList<TipListRecord>({
        filterPayload,
        pageSize: 12,
        fetchPage: async ({limit, nextToken}) => {
            const result = await client.models.Tip.list({
                limit,
                nextToken: nextToken ?? undefined,
                filter: {
                    published: {eq: true},
                    ...unref(filterPayload),
                } as any,
            })

            return {
                data: (result.data ?? []) as TipListRecord[],
                nextToken: result.nextToken ?? null,
            }
        },
    })

    return {
        tips,
        nextToken,
        initialLoading,
        loadError,
        hasLoadedOnce,
        listKey,
        loadMore,
        resetTipList,
    }
}
