import {computed, ref, type ComputedRef, type Ref} from 'vue'
import type {FilterUrlSyncField} from '@/composables/useFilterUrlSync'

export type FilterGroup = Record<string, any>

/**
 * What a single facet contributes to the overall (AND-combined) list of filter groups.
 * `null` means "this facet isn't active, contribute nothing". An array lets one facet contribute
 * more than one independent AND-condition (e.g. "quick filters" combining favourites/mine, which
 * should each narrow results independently rather than being OR'd together).
 */
export type FacetPayload = FilterGroup | FilterGroup[] | null

/**
 * The reactive engine behind one filter facet: owns its own selection state and knows how to turn
 * that state into a GraphQL filter fragment, clear itself, report whether it's active, and sync
 * itself with the URL. `useTipFilters`/`useStoreFilters` assemble a list of these and combine them
 * generically instead of hand-rolling `hasActiveFilters`/`filterPayload`/`clearAll` per field.
 */
export interface FacetEngine {
    clear: () => void
    count: ComputedRef<number>
    buildPayload: () => FacetPayload
    urlSync: FilterUrlSyncField
}

export interface SetFacetEngine extends FacetEngine {
    selected: Ref<Set<string>>
    toggle: (value: string) => void
    setSelected: (values: string[], isSelected: boolean) => void
}

export interface TextFacetEngine extends FacetEngine {
    value: Ref<string>
}

export interface NumberFacetEngine extends FacetEngine {
    value: Ref<number | null>
    setValue: (value: number | null) => void
}

/** Ready-made `buildPayload` for a checkbox-group facet that matches its field with exact equality. */
export function eqField(field: string): (selected: ReadonlySet<string>) => FilterGroup | null {
    return selected => buildEqGroup(field, [...selected])
}

/** Ready-made `buildPayload` for a checkbox-group facet that matches its field via `contains` (free-form string-array fields like `tagIds`). */
export function containsField(field: string): (selected: ReadonlySet<string>) => FilterGroup | null {
    return selected => buildContainsGroup(field, [...selected])
}

export function createSetFacetEngine(options: {
    urlKey: string
    buildPayload: (selected: ReadonlySet<string>) => FacetPayload
}): SetFacetEngine {
    const selected = ref(new Set<string>())

    function toggle(value: string) {
        const next = new Set(selected.value)

        if (next.has(value)) {
            next.delete(value)
        } else {
            next.add(value)
        }

        selected.value = next
    }

    function setSelected(values: string[], isSelected: boolean) {
        const next = new Set(selected.value)

        for (const value of values) {
            if (isSelected) {
                next.add(value)
            } else {
                next.delete(value)
            }
        }

        selected.value = next
    }

    function clear() {
        selected.value = new Set()
    }

    return {
        selected,
        toggle,
        setSelected,
        clear,
        count: computed(() => selected.value.size),
        buildPayload: () => options.buildPayload(selected.value),
        urlSync: {key: options.urlKey, kind: 'set', ref: selected},
    }
}

/**
 * Free-text facet (e.g. a search box). It never adds to the server filter: matching happens in the
 * browser, so `buildPayload` always returns `null`. It still counts as an active filter, clears
 * with the others and syncs to the URL.
 */
export function createTextFacetEngine(options: {urlKey: string}): TextFacetEngine {
    const value = ref('')

    return {
        value,
        clear: () => {
            value.value = ''
        },
        count: computed(() => value.value.trim() ? 1 : 0),
        buildPayload: () => null,
        urlSync: {key: options.urlKey, kind: 'text', ref: value},
    }
}

export function createNumberFacetEngine(options: {
    urlKey: string
    buildPayload: (value: number) => FacetPayload
}): NumberFacetEngine {
    const value = ref<number | null>(null)

    function setValue(next: number | null) {
        value.value = next
    }

    function clear() {
        value.value = null
    }

    return {
        value,
        setValue,
        clear,
        count: computed(() => value.value !== null ? 1 : 0),
        buildPayload: () => value.value === null ? null : options.buildPayload(value.value),
        urlSync: {key: options.urlKey, kind: 'number', ref: value},
    }
}

/** Combines every facet's payload into the top-level AND-of-groups shape the GraphQL filter expects. */
export function combineFacetPayloads(engines: FacetEngine[]): FilterGroup {
    const groups = engines.flatMap(engine => {
        const payload = engine.buildPayload()

        if (payload === null) return []

        return Array.isArray(payload) ? payload : [payload]
    })

    if (groups.length === 0) return {}
    if (groups.length === 1) return groups[0]

    return {and: groups}
}

export function combineFacetActive(engines: FacetEngine[]): boolean {
    return engines.some(engine => engine.count.value > 0)
}

export function sumFacetCounts(engines: FacetEngine[]): number {
    return engines.reduce((sum, engine) => sum + engine.count.value, 0)
}

export function clearFacetEngines(engines: FacetEngine[]): void {
    for (const engine of engines) engine.clear()
}

export function facetEnginesToUrlSyncFields(engines: FacetEngine[]): FilterUrlSyncField[] {
    return engines.map(engine => engine.urlSync)
}

function buildEqGroup(field: string, values: Array<string | number>): FilterGroup | null {
    if (values.length === 0) return null
    if (values.length === 1) return {[field]: {eq: values[0]}}

    return {
        or: values.map(value => ({[field]: {eq: value}})),
    }
}

function buildContainsGroup(field: string, values: string[]): FilterGroup | null {
    if (values.length === 0) return null
    if (values.length === 1) return {[field]: {contains: values[0]}}

    return {
        or: values.map(value => ({[field]: {contains: value}})),
    }
}

/**
 * Builds an `id`-matching filter group for a "Favourites" quick filter.
 *
 * `ModelIDInput` (AppSync/Amplify Data) has no `in` operator, so a favourites match has to be
 * expressed as an OR of `eq` clauses instead. When the user has no favourites yet, a sentinel ID
 * that can never match a real record is used so the filter still yields zero results rather than
 * being silently skipped (which would show all records instead of none).
 */
export function buildFavouritesIdGroup(ids: string[]): FilterGroup {
    if (ids.length === 0) return {id: {eq: '00000000-0000-0000-0000-000000000000'}}
    if (ids.length === 1) return {id: {eq: ids[0]}}

    return {
        or: ids.map(id => ({id: {eq: id}})),
    }
}
