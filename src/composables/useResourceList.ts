import {ref, shallowRef, unref, watch, type ComputedRef, type Ref} from 'vue'
import {captureHandledError} from '@/plugins/sentry'

export type ResourceListLoadDone = (status: 'ok' | 'empty' | 'error') => void

export function useResourceList<T>(options: {
    fetchPage: (params: { limit: number, nextToken: string | null }) => Promise<{ data: T[], nextToken?: string | null }>
    filterPayload: Ref<any> | ComputedRef<any>
    pageSize?: number
}): {
    items: Ref<T[]>
    nextToken: Ref<string | null>
    /** False once the last page has been fetched. */
    hasMore: Ref<boolean>
    initialLoading: Ref<boolean>
    loadError: Ref<boolean>
    hasLoadedOnce: Ref<boolean>
    listKey: Ref<number>
    loadMore: ({done}: { done: ResourceListLoadDone }) => Promise<void>
    /** Fetches every remaining page, one after another, until `shouldContinue` says stop or something fails. */
    loadAll: (shouldContinue?: () => boolean) => Promise<void>
    reset: () => void
} {
    const items = shallowRef<T[]>([])
    const nextToken = ref<string | null>(null)
    const initialLoading = ref(true)
    const loadError = ref(false)
    const hasLoadedOnce = ref(false)
    const listKey = ref(0)
    let isFetching = false
    // Bumped by every reset(): an answer for an older filter is dropped instead of filling the list.
    let generation = 0
    // Tracks whether a subsequent page is known to exist. Distinct from `nextToken.value === null`
    // meaning "nothing fetched yet" — this is only set once we've actually fetched the last page,
    // so a fresh `onLoad` call (e.g. from `v-infinite-scroll` mounting after our own explicit
    // initial/reset fetch already completed) can short-circuit instead of re-fetching page one.
    const hasMore = ref(true)

    async function loadMore({done}: { done: ResourceListLoadDone }) {
        if (isFetching) return
        if (hasLoadedOnce.value && !hasMore.value) {
            done('empty')
            return
        }
        isFetching = true
        const myGeneration = generation

        if (loadError.value) loadError.value = false

        try {
            const result = await options.fetchPage({
                limit: options.pageSize ?? 12,
                nextToken: nextToken.value,
            })

            if (myGeneration !== generation) {
                done('ok')
                return
            }

            items.value = [...items.value, ...result.data]
            nextToken.value = result.nextToken ?? null
            hasMore.value = nextToken.value !== null
            hasLoadedOnce.value = true
            initialLoading.value = false

            done(hasMore.value ? 'ok' : 'empty')
        } catch (error) {
            if (myGeneration !== generation) {
                done('ok')
                return
            }
            captureHandledError(error, {context: 'useResourceList.fetch'})
            console.error('Fetch resource list error:', error)
            initialLoading.value = false
            loadError.value = true
            done('error')
        } finally {
            // A newer generation owns the flag now (reset() cleared it and started its own fetch).
            if (myGeneration === generation) isFetching = false
        }
    }

    function reset() {
        generation += 1
        isFetching = false
        items.value = []
        nextToken.value = null
        initialLoading.value = true
        loadError.value = false
        hasLoadedOnce.value = false
        hasMore.value = true
        listKey.value += 1

        // `v-infinite-scroll` isn't mounted at all while `initialLoading` is true (see
        // `FilterableResourceLayout`), so there's no risk of a competing `onLoad` call leaving its
        // internal loading state stuck — it's simply not in the tree yet. Kick off the first page
        // load for the new filters ourselves; `loadMore`'s `isFetching` guard keeps this idempotent
        // if `v-infinite-scroll`'s own `onLoad` also fires once it mounts after this resolves.
        void loadMore({done: () => {}})
    }

    async function loadAll(shouldContinue: () => boolean = () => true) {
        while (hasMore.value && !loadError.value && shouldContinue()) {
            if (isFetching) {
                // A page is already in flight (e.g. the initial load); wait for it instead of spinning.
                await new Promise(resolve => setTimeout(resolve, 50))
                continue
            }

            await loadMore({done: () => {}})
        }
    }

    watch(() => unref(options.filterPayload), reset, {deep: true})

    // `v-infinite-scroll` isn't mounted until `loading` is false (see `FilterableResourceLayout`),
    // so — just like after a filter-driven `reset()` — nothing would otherwise trigger the very
    // first page load. Kick that off explicitly here too.
    void loadMore({done: () => {}})

    return {
        items,
        nextToken,
        hasMore,
        initialLoading,
        loadError,
        hasLoadedOnce,
        listKey,
        loadMore,
        loadAll,
        reset,
    }
}
