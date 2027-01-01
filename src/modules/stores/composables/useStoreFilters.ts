import {computed, toValue, type ComputedRef, type MaybeRefOrGetter, type Ref} from 'vue'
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
    type FilterGroup,
    type SetFacetEngine,
} from '@/composables/filterFacetEngine'
import type {FilterUrlSyncField} from '@/composables/useFilterUrlSync'
import {useStoreFieldOptions} from '@/modules/stores/composables/useStoreFieldOptions'
import type {StoreTagCategoryGroup} from '@/modules/stores/composables/useStoreTagCategories'
import {closedStoresHidden, SHOW_CLOSED_VALUE} from '@/modules/stores/utils/storeClosed'

export type StoreListFilterPayload = Record<string, any>

export interface UseStoreFiltersOptions {
    tagCategories?: ComputedRef<StoreTagCategoryGroup[]>
    /** IDs of stores the current user has favourited — powers the "Favourites" quick filter. */
    favouriteIds?: MaybeRefOrGetter<ReadonlySet<string>>
    /** Whether the "Favourites" quick filter should be shown (typically: user is signed in). */
    showFavouritesFilter?: MaybeRefOrGetter<boolean>
    /** Current signed-in user's id — powers the "My Stores" quick filter. */
    currentUserId?: MaybeRefOrGetter<string | null | undefined>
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
    /** Free-text search, matched in the browser (see `searchedStores` on the list page). */
    search: Ref<string>
    clearAll: () => void
    hasActiveFilters: ComputedRef<boolean>
    activeFilterCount: ComputedRef<number>
    filterPayload: ComputedRef<StoreListFilterPayload>
    urlSyncFields: FilterUrlSyncField[]
    /** The "My Stores" quick filter is on. */
    isViewingMine: ComputedRef<boolean>
    /** Closed stores are left out of the list: "Show closed stores" is off and no own-stores quick filter is on. */
    closedHidden: ComputedRef<boolean>
    /** The quick filters (`favourites`, `mine`): the page's actions toggle them. */
    quickFilters: Pick<SetFacetEngine, 'selected' | 'toggle'>
    /** "Where to buy": `shop` and/or `web` (see `utils/whereToBuy.ts`). */
    whereToBuy: Pick<SetFacetEngine, 'selected' | 'toggle'>
} {
    const {t} = useI18n()
    const {priceRangeOptions, shippingTimeOptions, shipFromOptions, paymentMethodOptions} = useStoreFieldOptions()

    const tagsEngine = createSetFacetEngine({urlKey: 'tags', buildPayload: containsField('tagIds')})
    const priceRangeEngine = createSetFacetEngine({urlKey: 'price', buildPayload: eqField('priceRange')})
    const shippingTimeEngine = createSetFacetEngine({urlKey: 'shipping', buildPayload: eqField('shippingTime')})
    const shipFromEngine = createSetFacetEngine({urlKey: 'shipFrom', buildPayload: containsField('shipFrom')})
    const paymentMethodsEngine = createSetFacetEngine({urlKey: 'payment', buildPayload: containsField('paymentMethods')})
    const quickFiltersEngine = createSetFacetEngine({
        urlKey: 'quick',
        buildPayload: selected => {
            const groups: FilterGroup[] = []

            if (selected.has('favourites')) {
                groups.push(buildFavouritesIdGroup([...toValue(options.favouriteIds ?? new Set<string>())]))
            }
            if (selected.has('mine')) {
                groups.push(buildOwnerGroup(toValue(options.currentUserId)))
            }

            return groups
        },
    })

    // `?closed=1`. Closed stores are hidden in the browser (see `closedStoresHidden`), so this adds nothing to the server filter.
    const showClosedEngine = createSetFacetEngine({urlKey: 'closed', buildPayload: () => null})

    // `?where=shop,web`. Needs the shops, which load apart from the stores, so the page filters in the browser (`matchesWhereToBuy`).
    const whereToBuyEngine = createSetFacetEngine({urlKey: 'where', buildPayload: () => null})

    const searchEngine = createTextFacetEngine({urlKey: 'q'})

    const engines: FacetEngine[] = [
        searchEngine,
        whereToBuyEngine,
        tagsEngine,
        priceRangeEngine,
        shippingTimeEngine,
        shipFromEngine,
        paymentMethodsEngine,
        quickFiltersEngine,
        showClosedEngine,
    ]

    const isViewingMine = computed(() => quickFiltersEngine.selected.value.has('mine'))
    const closedHidden = computed(() => closedStoresHidden({
        showClosed: showClosedEngine.selected.value.has(SHOW_CLOSED_VALUE),
        quick: quickFiltersEngine.selected.value,
    }))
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
                heading: t('stores.filter.quickFiltersHeading'),
                headingIcon: 'mdi:tune-variant',
                presentation: 'rows',
                openOnSmallScreens: true,
                options: [
                    {value: 'favourites', label: t('stores.filter.favourites'), icon: 'mdi:heart'},
                    {value: 'mine', label: t('stores.filter.myStores'), icon: 'mdi:account'},
                ],
                selected: quickFiltersEngine.selected,
                onToggle: quickFiltersEngine.toggle,
            })
        }

        if (options.tagCategories) {
            nextFacets.push({
                id: 'tags',
                type: 'categorized-checkbox-group',
                domId: 'tags',
                heading: t('stores.filter.tagsHeading'),
                headingIcon: 'mdi:tag-multiple',
                groups: options.tagCategories.value.map(category => {
                    const categoryName = category.id === null ? t('stores.filter.uncategorized') : category.name

                    return {
                        id: category.id,
                        name: categoryName,
                        options: category.tags.map(tag => ({
                            value: tag.id,
                            label: tag.name ?? tag.id,
                            color: category.color ?? undefined,
                        })),
                        selectAllLabel: t('stores.filter.selectAllInCategory', {category: categoryName}),
                        color: category.color ?? undefined,
                    }
                }),
                selected: tagsEngine.selected,
                onToggle: tagsEngine.toggle,
                onSetGroupSelected: tagsEngine.setSelected,
            })
        }

        // Where the shops are (and near me) is drawn by the page: it needs the shops, which load apart from the stores.
        nextFacets.push({
            id: 'whereToBuy',
            type: 'custom',
            domId: 'where-to-buy',
            heading: t('stores.whereToBuy.heading'),
            headingIcon: 'mdi:storefront-outline',
            excludeFromChips: true,
            openOnSmallScreens: true,
        })

        nextFacets.push(
            {
                id: 'priceRange',
                type: 'checkbox-group',
                domId: 'price-range',
                heading: t('stores.filter.price.range.heading'),
                headingIcon: 'mdi:cash-multiple',
                presentation: 'segmented',
                options: priceRangeOptions.value,
                selected: priceRangeEngine.selected,
                onToggle: priceRangeEngine.toggle,
            },
            {
                id: 'shippingTime',
                type: 'checkbox-group',
                domId: 'shipping-time',
                heading: t('stores.filter.shipping.time.heading'),
                headingIcon: 'mdi:truck-fast-outline',
                presentation: 'list',
                options: shippingTimeOptions.value,
                selected: shippingTimeEngine.selected,
                onToggle: shippingTimeEngine.toggle,
            },
            {
                id: 'shipFrom',
                type: 'checkbox-group',
                domId: 'ship-from',
                heading: t('stores.filter.ship.from.heading'),
                headingIcon: 'mdi:earth',
                presentation: 'list',
                options: shipFromOptions.value,
                selected: shipFromEngine.selected,
                onToggle: shipFromEngine.toggle,
            },
            {
                id: 'paymentMethods',
                type: 'checkbox-group',
                domId: 'payment-methods',
                heading: t('stores.filter.paymentMethodsHeading'),
                headingIcon: 'mdi:credit-card-outline',
                presentation: 'list',
                options: paymentMethodOptions.value,
                selected: paymentMethodsEngine.selected,
                onToggle: paymentMethodsEngine.toggle,
            },
            {
                id: 'showClosed',
                type: 'checkbox-group',
                domId: 'show-closed',
                heading: t('stores.closed.heading'),
                headingIcon: 'mdi:store-off',
                presentation: 'list',
                options: [{value: SHOW_CLOSED_VALUE, label: t('stores.closed.showClosed')}],
                selected: showClosedEngine.selected,
                onToggle: showClosedEngine.toggle,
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
        isViewingMine,
        closedHidden,
        quickFilters: quickFiltersEngine,
        whereToBuy: whereToBuyEngine,
    }
}

/**
 * Builds an `owner`-matching filter group for the "My Stores" quick filter. Falls back to the same
 * sentinel-id pattern as favourites if, for whatever reason, no signed-in user id is available —
 * the filter is only ever shown to signed-in users, so this is a defensive no-match fallback.
 */
function buildOwnerGroup(ownerId: string | null | undefined): FilterGroup {
    return {owner: {eq: ownerId ?? '00000000-0000-0000-0000-000000000000'}}
}
