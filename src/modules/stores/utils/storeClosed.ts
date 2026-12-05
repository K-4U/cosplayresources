/** A store a confirmed report marked as closed (`closedAt` is written only by the store-reports Lambda). */
export const isClosedStore = (store: { closedAt?: string | null }): boolean => !!store.closedAt

/** The one value of the "Show closed stores" facet: `?closed=1`. */
export const SHOW_CLOSED_VALUE = '1'

/** Quick filters that always list closed stores: your own, and the visitor's own favourites. */
const ALWAYS_SHOWN_QUICK_FILTERS = ['mine', 'favourites'] as const

/**
 * Whether the stores list hides closed stores right now: yes, unless the "Show closed stores" toggle is on or a quick
 * filter that is about the visitor's own stores (`mine`, `favourites`) is.
 */
export function closedStoresHidden(options: {
    showClosed: boolean
    quick: ReadonlySet<string>
}): boolean {
    if (options.showClosed) return false
    return !ALWAYS_SHOWN_QUICK_FILTERS.some(value => options.quick.has(value))
}

/** The stores to list: the closed ones are dropped while they are hidden. */
export function withoutHiddenClosed<T extends { closedAt?: string | null }>(stores: readonly T[], hidden: boolean): T[] {
    return hidden ? stores.filter(store => !isClosedStore(store)) : [...stores]
}
