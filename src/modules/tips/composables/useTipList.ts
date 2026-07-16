import {ref, unref, watch, type ComputedRef, type Ref} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'

export type TipListRecord = Schema['Tip']['type'] & {
    tagIds?: string[] | null
    published?: boolean | null
    skillLevel?: number | null
    timeRequired?: string | null
    budgetImpact?: string | null
    safetyWarnings?: string[] | null
}

export type TipListFilterRef = Ref<Record<string, any>> | ComputedRef<Record<string, any>>
export type TipListLoadDone = (status: 'ok' | 'empty' | 'error') => void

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

    const tips = ref<TipListRecord[]>([])
    const nextToken = ref<string | null>(null)
    const initialLoading = ref(true)
    const loadError = ref(false)
    const hasLoadedOnce = ref(false)
    const listKey = ref(0)

    async function loadMore({done}: { done: TipListLoadDone }) {
        if (loadError.value) loadError.value = false

        try {
            const result = await client.models.Tip.list({
                limit: 12,
                nextToken: nextToken.value ?? undefined,
                filter: {
                    published: {eq: true},
                    ...unref(filterPayload),
                } as any,
            })

            const newItems = (result.data ?? []) as TipListRecord[]
            tips.value = [...tips.value, ...newItems]
            nextToken.value = result.nextToken ?? null
            hasLoadedOnce.value = true
            initialLoading.value = false

            done(nextToken.value ? 'ok' : 'empty')
        } catch (error) {
            console.error('Fetch tips error:', error)
            initialLoading.value = false
            loadError.value = true
            done('error')
        }
    }

    function resetTipList() {
        tips.value = []
        nextToken.value = null
        initialLoading.value = true
        loadError.value = false
        hasLoadedOnce.value = false
        listKey.value += 1
    }

    watch(() => unref(filterPayload), resetTipList, {deep: true})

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
