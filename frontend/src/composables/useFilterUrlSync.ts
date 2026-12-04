import {watch, type Ref} from 'vue'
import {useRoute, useRouter} from 'vue-router'

export type FilterUrlSyncSetField = {
    /** Query string key this field reads from / writes to. */
    key: string
    kind: 'set'
    ref: Ref<Set<string>>
}

export type FilterUrlSyncNumberField = {
    key: string
    kind: 'number'
    ref: Ref<number | null>
}

export type FilterUrlSyncTextField = {
    key: string
    kind: 'text'
    ref: Ref<string>
}

export type FilterUrlSyncField = FilterUrlSyncSetField | FilterUrlSyncNumberField | FilterUrlSyncTextField

/**
 * Two-way syncs a set of filter refs with the current route's query string, so that filterable
 * list pages (Tips, Stores, ...) behave like this:
 *
 * - Arriving fresh from anywhere else (nav bar, home page, ...) always starts with no filters,
 *   because that navigation targets the plain path with no query string.
 * - Navigating to a detail page and back restores the filters, because the list route's history
 *   entry still carries whatever query string was last written to it — the browser simply
 *   restores that URL.
 *
 * Filter changes use `router.replace` (not `push`) so toggling filters never grows the history
 * stack — there is still only one history entry for the list route, its query just gets updated
 * in place. Hydration from the route happens synchronously (not in `onMounted`) so the very first
 * data fetch already reflects any restored filters instead of flashing unfiltered results first.
 *
 * Both directions (refs -> route, route -> refs) are guarded by a content-equality check before
 * writing anything. Without it, hydrating from the route creates new `Set` instances, which
 * re-triggers the refs -> route watcher, which produces a new route-query object, which
 * re-triggers the route -> refs watcher, forever. Only writing when the serialized content
 * actually differs makes both watchers converge after a single hydrate/replace instead of
 * ping-ponging.
 */
export function useFilterUrlSync(fields: FilterUrlSyncField[]): void {
    const route = useRoute()
    const router = useRouter()

    hydrateFromRoute()

    watch(
        () => fields.map(field => serializeField(field)).join('&'),
        () => {
            if (fieldsQueryEqual(currentFieldsQuery(), routeFieldsQuery())) return
            void router.replace({query: buildQuery()})
        },
    )

    watch(
        () => route.query,
        () => {
            if (fieldsQueryEqual(currentFieldsQuery(), routeFieldsQuery())) return
            hydrateFromRoute()
        },
    )

    function hydrateFromRoute() {
        for (const field of fields) {
            const raw = route.query[field.key]
            const rawValue = Array.isArray(raw) ? raw[0] : raw

            if (field.kind === 'set') {
                field.ref.value = rawValue ? new Set(rawValue.split(',').filter(Boolean)) : new Set()
            } else if (field.kind === 'text') {
                field.ref.value = rawValue ?? ''
            } else {
                const parsed = rawValue ? Number(rawValue) : NaN
                field.ref.value = Number.isFinite(parsed) ? parsed : null
            }
        }
    }

    /** Current field values, serialized the same way as `routeFieldsQuery`, read from the refs. */
    function currentFieldsQuery(): Record<string, string> {
        const query: Record<string, string> = {}

        for (const field of fields) {
            if (field.kind === 'set') {
                if (field.ref.value.size > 0) query[field.key] = [...field.ref.value].sort().join(',')
            } else if (field.kind === 'text') {
                if (field.ref.value) query[field.key] = field.ref.value
            } else if (field.ref.value !== null) {
                query[field.key] = String(field.ref.value)
            }
        }

        return query
    }

    /** Current field values as they exist in the route's query string right now. */
    function routeFieldsQuery(): Record<string, string> {
        const query: Record<string, string> = {}

        for (const field of fields) {
            const raw = route.query[field.key]
            const value = Array.isArray(raw) ? raw[0] : raw
            if (value) query[field.key] = value
        }

        return query
    }

    function fieldsQueryEqual(a: Record<string, string>, b: Record<string, string>): boolean {
        const keys = new Set([...Object.keys(a), ...Object.keys(b)])
        for (const key of keys) {
            if (a[key] !== b[key]) return false
        }
        return true
    }

    function buildQuery(): Record<string, string> {
        const query: Record<string, string> = {}

        for (const key of Object.keys(route.query)) {
            const value = route.query[key]
            if (typeof value === 'string' && !fields.some(field => field.key === key)) {
                query[key] = value
            }
        }

        for (const field of fields) {
            if (field.kind === 'set') {
                if (field.ref.value.size > 0) query[field.key] = [...field.ref.value].join(',')
            } else if (field.kind === 'text') {
                if (field.ref.value) query[field.key] = field.ref.value
            } else if (field.ref.value !== null) {
                query[field.key] = String(field.ref.value)
            }
        }

        return query
    }

    function serializeField(field: FilterUrlSyncField): string {
        if (field.kind === 'set') return [...field.ref.value].sort().join(',')
        return String(field.ref.value)
    }
}
