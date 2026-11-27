/** Lowercases and strips accents so "Café" matches "cafe". */
export function normalizeSearchText(value: string): string {
    return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

/**
 * Case-insensitive match of a free-text query against a record's searchable text. Every word in the query
 * has to appear somewhere in `parts` (so "eva foam" finds "EVA Foam EU"). An empty query matches everything.
 *
 * Lists run this in the browser because DynamoDB `contains` filters are case-sensitive.
 */
export function matchesSearch(query: string, parts: Array<string | null | undefined>): boolean {
    const words = normalizeSearchText(query).split(/\s+/).filter(Boolean)
    if (words.length === 0) return true

    const haystack = normalizeSearchText(parts.filter(Boolean).join(' '))

    return words.every(word => haystack.includes(word))
}
