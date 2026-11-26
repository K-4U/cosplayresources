import {computed, toValue, type ComputedRef, type MaybeRefOrGetter} from 'vue'
import {useI18n} from 'vue-i18n'
import type {FilterFacetConfig} from '@/composables/filterFacets'
import {
    buildFavouritesIdGroup,
    clearFacetEngines,
    combineFacetActive,
    combineFacetPayloads,
    containsField,
    createSetFacetEngine,
    createTextFacetEngine,
    eqField,
    facetEnginesToUrlSyncFields,
    sumFacetCounts,
    type FacetEngine,
} from '@/composables/filterFacetEngine'
import type {FilterUrlSyncField} from '@/composables/useFilterUrlSync'
import type {Ref} from 'vue'
import {useStoreFieldOptions} from '@/modules/stores/composables/useStoreFieldOptions'
import type {StoreTagCategoryGroup} from '@/modules/stores/composables/useStoreTagCategories'

export type StoreListFilterPayload = Record<string, any>

export interface UseStoreFiltersOptions {
    tagCategories?: ComputedRef<StoreTagCategoryGroup[]>
    /** IDs of stores the current user has favourited — powers the "Favourites" quick filter. */
    favouriteIds?: MaybeRefOrGetter<ReadonlySet<string>>
    /** Whether the "Favourites" quick filter should be shown (typically: user is signed in). */
    showFavouritesFilter?: MaybeRefOrGetter<boolean>
}

/**
 * Store list filter state for the public stores index.
 *
 * `tagIds` is a free-form string array on `Store`, so this composable treats tag filtering as exact
 * string matching against known tag ids surfaced by the UI.
 *
 * Amplify Data docs confirm top-level `or: [...]` groups for `list({filter})` queries.
 * This composable assumes the same GraphQL-style filter input also supports `and: [...]`, which is
 * how multiple OR groups are combined across facets without losing AND semantics between facets.
 *
 * Each facet's reactive state/query-building logic lives in a `FacetEngine` (see
 * `filterFacetEngine.ts`) — `hasActiveFilters`, `filterPayload`, `clearAll` and the URL-sync field
 * list are all generic reductions over the engine list, rather than one hand-written case per field.
 */
export function useStoreFilters(options: UseStoreFiltersOptions = {}): {
    facets: ComputedRef<FilterFacetConfig[]>
    /** Free-text search, matched in the browser (see `storeMatchesSearch`). */
    search: Ref<string>
    clearAll: () => void
    hasActiveFilters: ComputedRef<boolean>
    activeFilterCount: ComputedRef<number>
    filterPayload: ComputedRef<StoreListFilterPayload>
    urlSyncFields: FilterUrlSyncField[]
} {
    const {t} = useI18n()
    const {priceRangeOptions, shippingTimeOptions, shipFromOptions} = useStoreFieldOptions()

    const tagsEngine = createSetFacetEngine({urlKey: 'tags', buildPayload: containsField('tagIds')})
    const priceRangeEngine = createSetFacetEngine({urlKey: 'price', buildPayload: eqField('priceRange')})
    const shippingTimeEngine = createSetFacetEngine({urlKey: 'shipping', buildPayload: eqField('shippingTime')})
    const shipFromEngine = createSetFacetEngine({urlKey: 'shipFrom', buildPayload: containsField('shipFrom')})
    const quickFiltersEngine = createSetFacetEngine({
        urlKey: 'quick',
        buildPayload: selected => selected.has('favourites')
            ? buildFavouritesIdGroup([...toValue(options.favouriteIds ?? new Set<string>())])
            : null,
    })

    const searchEngine = createTextFacetEngine({urlKey: 'q'})

    const engines: FacetEngine[] = [searchEngine, tagsEngine, priceRangeEngine, shippingTimeEngine, shipFromEngine, quickFiltersEngine]

    const hasActiveFilters = computed(() => combineFacetActive(engines))
    const activeFilterCount = computed(() => sumFacetCounts(engines))
    const filterPayload = computed<StoreListFilterPayload>(() => combineFacetPayloads(engines))
    const urlSyncFields = facetEnginesToUrlSyncFields(engines)

    const facets = computed<FilterFacetConfig[]>(() => {
        const nextFacets: FilterFacetConfig[] = []

        if (toValue(options.showFavouritesFilter)) {
            nextFacets.push({
                id: 'quickFilters',
                type: 'checkbox-group',
                domId: 'quick-filters',
                heading: t('stores.filterQuickFiltersHeading'),
                headingIcon: 'mdi:tune-variant',
                options: [{value: 'favourites', label: t('stores.filterFavourites'), icon: 'mdi:heart'}],
                selected: quickFiltersEngine.selected,
                onToggle: quickFiltersEngine.toggle,
            })
        }

        if (options.tagCategories) {
            nextFacets.push({
                id: 'tags',
                type: 'categorized-checkbox-group',
                domId: 'tags',
                heading: t('stores.filterTagsHeading'),
                headingIcon: 'mdi:tag-multiple',
                groups: options.tagCategories.value.map(category => {
                    const categoryName = category.id === null ? t('stores.filterUncategorized') : category.name

                    return {
                        id: category.id,
                        name: categoryName,
                        options: category.tags.map(tag => ({
                            value: tag.id,
                            label: tag.name ?? tag.id,
                        })),
                        selectAllLabel: t('stores.filterSelectAllInCategory', {category: categoryName}),
                    }
                }),
                selected: tagsEngine.selected,
                onToggle: tagsEngine.toggle,
                onSetGroupSelected: tagsEngine.setSelected,
            })
        }

        nextFacets.push(
            {
                id: 'priceRange',
                type: 'checkbox-group',
                domId: 'price-range',
                heading: t('stores.filterPriceRangeHeading'),
                headingIcon: 'mdi:cash-multiple',
                options: priceRangeOptions.value,
                selected: priceRangeEngine.selected,
                onToggle: priceRangeEngine.toggle,
            },
            {
                id: 'shippingTime',
                type: 'checkbox-group',
                domId: 'shipping-time',
                heading: t('stores.filterShippingTimeHeading'),
                headingIcon: 'mdi:truck-fast-outline',
                options: shippingTimeOptions.value,
                selected: shippingTimeEngine.selected,
                onToggle: shippingTimeEngine.toggle,
            },
            {
                id: 'shipFrom',
                type: 'checkbox-group',
                domId: 'ship-from',
                heading: t('stores.filterShipFromHeading'),
                headingIcon: 'mdi:earth',
                options: shipFromOptions.value,
                selected: shipFromEngine.selected,
                onToggle: shipFromEngine.toggle,
            },
        )

        return nextFacets
    })

    function clearAll() {
        clearFacetEngines(engines)
    }

    return {
        facets,
        search: searchEngine.value,
        clearAll,
        hasActiveFilters,
        activeFilterCount,
        filterPayload,
        urlSyncFields,
    }
}
