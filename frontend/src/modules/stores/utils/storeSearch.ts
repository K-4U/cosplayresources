import type {StoreListRecord} from '@/modules/stores/composables/useStoreList'
import {matchesSearch} from '@/utils/textSearch'

/** Matches a store's name, description, URL and tag names against the search query. */
export function storeMatchesSearch(store: StoreListRecord, query: string, tagNames: string[] = []): boolean {
    return matchesSearch(query, [store.name, store.description, store.url, ...tagNames])
}
