/** The two values of the "Where to buy" facet: `?where=shop,web`. */
export const WHERE_SHOP = 'shop'
export const WHERE_WEB = 'web'

/** A store with at least one open shop to go to. */
export const hasOpenShop = (shops: readonly unknown[] | undefined): boolean => !!shops?.length

/** A webshop: a website and no open shop. A store with both is "physical shop", not "webshop only". */
export const isWebshopOnly = (store: {url?: string | null}, shops: readonly unknown[] | undefined): boolean =>
    !!store.url?.trim() && !hasOpenShop(shops)

/**
 * Whether a store passes "Where to buy". Nothing picked = every store; both picked = a store with either.
 * Near me implies a physical shop, so it asks for one even when "Has a physical shop" is not ticked.
 */
export function matchesWhereToBuy(
    store: {url?: string | null},
    shops: readonly unknown[] | undefined,
    selected: ReadonlySet<string>,
    nearMe = false,
): boolean {
    if (nearMe && !hasOpenShop(shops)) return false
    if (!selected.size) return true
    return (selected.has(WHERE_SHOP) && hasOpenShop(shops)) || (selected.has(WHERE_WEB) && isWebshopOnly(store, shops))
}
