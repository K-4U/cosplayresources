import type {RouteLocationNormalizedLoaded} from 'vue-router'

/** Just what the lookup needs of the data client (`useData()`): the model's reads, Store and Tip have `getBySlug`. */
interface SlugClient {
    models: Record<string, any>
}

/**
 * The item an `/stores/:slug` or `/tips/:slug` URL points at: by its slug, else by its id (links that only know the id: a
 * notification, a report), else by a slug it used to have (the item was renamed). Null when there is none the caller may see.
 */
export async function findBySlugParam<T extends { slug?: string | null }>(client: SlugClient, model: string, param: string): Promise<T | null> {
    const api = client.models[model]!
    const bySlug = await api.getBySlug({slug: param})
    if (bySlug.data) return bySlug.data as T
    const byId = await api.get({id: param})
    if (byId.data) return byId.data as T

    let nextToken: string | null | undefined
    do {
        const page = await api.list({filter: {previousSlugs: {contains: param}}, nextToken})
        if (page.data?.length) return page.data[0] as T
        nextToken = page.nextToken
    } while (nextToken)
    return null
}

/**
 * Shows the item's current slug in the address bar when the URL had its id or an old slug. Only the address changes (no
 * navigation: the page is keyed by path and would load twice), as the add page does for the edit URL of a new draft.
 */
export function showCanonicalSlug(route: RouteLocationNormalizedLoaded, item: { slug?: string | null }) {
    const current = String((route.params as Record<string, unknown>).slug ?? '')
    if (!item.slug || item.slug === current) return
    const path = route.path.replace(`/${encodeURIComponent(current)}`, `/${encodeURIComponent(item.slug)}`)
    window.history.replaceState(window.history.state, '', `${path}${window.location.search}${window.location.hash}`)
}

/** URL of an item's page: by slug, by id while it has none. */
export const itemPath = (base: string, item: { id: string; slug?: string | null }) => `${base}/${encodeURIComponent(item.slug || item.id)}`
export const storePath = (store: { id: string; slug?: string | null }) => itemPath('/stores', store)
export const newsPath = (item: { id: string; slug?: string | null }) => itemPath('/news', item)
export const tipPath = (tip: { id: string; slug?: string | null }) => itemPath('/tips', tip)
