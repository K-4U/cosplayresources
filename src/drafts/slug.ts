import {slugify} from '@/utils/slugify'

/** Words that are routes under the list page (`/tips/add`), so no item may take them as its URL name. */
const RESERVED = new Set(['add', 'edit'])

/** What a slug (`foo`, `foo-2`) is made from: the slugified name without the collision suffix. */
export function slugBase(name: string, fallback: string) {
    const base = slugify(name) || fallback
    return RESERVED.has(base) ? `${base}-${fallback}` : base
}

export interface SlugState {
    slug?: string | null
    previousSlugs?: (string | null)[] | null
}

/**
 * The slug an item should have for this name, and the slugs it had before. An item keeps its slug while the name still
 * gives the same base (so `foo-2` stays `foo-2`); a changed name gets a new slug and the old one moves to `previousSlugs`
 * (old links redirect) when `keepOld` says the old one was ever public. `isTaken` says whether another item owns a slug (`foo`, then `foo-2`, `foo-3`, ...).
 */
export async function pickSlug(
    name: string,
    fallback: string,
    current: SlugState | null,
    keepOld: boolean,
    isTaken: (slug: string) => Promise<boolean>,
): Promise<{ slug: string; previousSlugs: string[] }> {
    const base = slugBase(name, fallback)
    const previous = (current?.previousSlugs ?? []).filter((slug): slug is string => !!slug)
    const own = current?.slug
    if (own && (own === base || new RegExp(`^${base}-\\d+$`).test(own))) return {slug: own, previousSlugs: previous}

    let slug = base
    for (let n = 2; await isTaken(slug); n += 1) slug = `${base}-${n}`
    const kept = previous.filter(old => old !== slug)
    return {slug, previousSlugs: own && keepOld ? [...kept.filter(old => old !== own), own] : kept}
}
