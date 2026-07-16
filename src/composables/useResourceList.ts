import {ref, shallowRef, unref, watch, type ComputedRef, type Ref} from 'vue'

export type ResourceListLoadDone = (status: 'ok' | 'empty' | 'error') => void

export function useResourceList<T>(options: {
    fetchPage: (params: { limit: number, nextToken: string | null }) => Promise<{ data: T[], nextToken?: string | null }>
    filterPayload: Ref<any> | ComputedRef<any>
    pageSize?: number
}): {
    items: Ref<T[]>
    nextToken: Ref<string | null>
    initialLoading: Ref<boolean>
    loadError: Ref<boolean>
    hasLoadedOnce: Ref<boolean>
    listKey: Ref<number>
    loadMore: ({done}: { done: ResourceListLoadDone }) => Promise<void>
    reset: () => void
} {
    const items = shallowRef<T[]>([])
    const nextToken = ref<string | null>(null)
    const initialLoading = ref(true)
    const loadError = ref(false)
    const hasLoadedOnce = ref(false)
    const listKey = ref(0)

    async function loadMore({done}: { done: ResourceListLoadDone }) {
        if (loadError.value) loadError.value = false

        try {
            const result = await options.fetchPage({
                limit: options.pageSize ?? 12,
                nextToken: nextToken.value,
            })

            items.value = [...items.value, ...result.data]
            nextToken.value = result.nextToken ?? null
            hasLoadedOnce.value = true
            initialLoading.value = false

            done(nextToken.value ? 'ok' : 'empty')
        } catch (error) {
            console.error('Fetch resource list error:', error)
            initialLoading.value = false
            loadError.value = true
            done('error')
        }
    }

    function reset() {
        items.value = []
        nextToken.value = null
        initialLoading.value = true
        loadError.value = false
        hasLoadedOnce.value = false
        listKey.value += 1
    }

    watch(() => unref(options.filterPayload), reset, {deep: true})

    return {
        items,
        nextToken,
        initialLoading,
        loadError,
        hasLoadedOnce,
        listKey,
        loadMore,
        reset,
    }
}
