import {toValue, unref, type ComputedRef, type MaybeRefOrGetter, type Ref} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import {PUBLISHED_FILTER} from '@/drafts/published'
import {useResourceList, type ResourceListLoadDone} from '@/composables/useResourceList'

export type TipListRecord = Schema['Tip']['type'] & {
    tagIds?: string[] | null
    published?: boolean | null
    skillLevel?: number | null
    timeRequired?: string | null
    budgetImpact?: string | null
    safetyWarnings?: string[] | null
    /** Never published: comes from a Draft, so it has no detail page yet and opens in the editor. */
    draftOnly?: boolean
}

export type TipListFilterRef = Ref<Record<string, any>> | ComputedRef<Record<string, any>>
export type TipListLoadDone = ResourceListLoadDone

export interface UseTipListOptions {
    /** Whether to restrict results to published tips (default: true). Set to false while viewing
     * the "My Tips" quick filter so the owner's drafts appear alongside their published tips. */
    restrictToPublished?: MaybeRefOrGetter<boolean>
}

/**
 * Infinite-scroll tip list state.
 * Watches external filter payload and resets pagination whenever the payload changes.
 */
export function useTipList(filterPayload: TipListFilterRef, options: UseTipListOptions = {}): {
    tips: Ref<TipListRecord[]>
    nextToken: Ref<string | null>
    hasMore: Ref<boolean>
    initialLoading: Ref<boolean>
    loadError: Ref<boolean>
    hasLoadedOnce: Ref<boolean>
    listKey: Ref<number>
    loadMore: ({done}: { done: TipListLoadDone }) => Promise<void>
    loadAll: (shouldContinue?: () => boolean) => Promise<void>
    resetTipList: () => void
} {
    const client = useData()
    const {
        items: tips,
        nextToken,
        hasMore,
        initialLoading,
        loadError,
        hasLoadedOnce,
        listKey,
        loadMore,
        loadAll,
        reset: resetTipList,
    } = useResourceList<TipListRecord>({
        filterPayload,
        pageSize: 12,
        fetchPage: async ({limit, nextToken}) => {
            const restrictToPublished = toValue(options.restrictToPublished) ?? true

            const result = await client.models.Tip.list({
                limit,
                nextToken: nextToken ?? undefined,
                filter: {
                    ...(restrictToPublished ? PUBLISHED_FILTER : {}),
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
        hasMore,
        initialLoading,
        loadError,
        hasLoadedOnce,
        listKey,
        loadMore,
        loadAll,
        resetTipList,
    }
}
