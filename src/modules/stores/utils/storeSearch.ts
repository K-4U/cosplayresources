import type {StoreListRecord} from '@/modules/stores/composables/useStoreList'

/** Lowercases and strips accents so "Café" matches "cafe". */
export function normalizeSearchText(value: string): string {
    return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

/**
 * Case-insensitive match on a store's name, description, URL and tag names. Every word in the query
 * has to appear somewhere (so "eva foam" finds "EVA Foam EU"). An empty query matches everything.
 *
 * This runs in the browser because DynamoDB `contains` filters are case-sensitive.
 */
export function storeMatchesSearch(store: StoreListRecord, query: string, tagNames: string[] = []): boolean {
    const words = normalizeSearchText(query).split(/\s+/).filter(Boolean)
    if (words.length === 0) return true

    const haystack = normalizeSearchText([store.name, store.description, store.url, ...tagNames].filter(Boolean).join(' '))

    return words.every(word => haystack.includes(word))
}
