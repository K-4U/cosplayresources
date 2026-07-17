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
    eqField,
    facetEnginesToUrlSyncFields,
    sumFacetCounts,
    type FacetEngine,
} from '@/composables/filterFacetEngine'
import type {FilterUrlSyncField} from '@/composables/useFilterUrlSync'
import type {StoreTagCategoryGroup} from '@/modules/stores/composables/useStoreTagCategories'

export type StoreListFilterPayload = Record<string, any>

export interface UseStoreFiltersOptions {
    tagCategories?: ComputedRef<StoreTagCategoryGroup[]>
    /** IDs of stores the current user has favourited — powers the "Favourites" quick filter. */
    favouriteIds?: MaybeRefOrGetter<ReadonlySet<string>>
    /** Whether the "Favourites" quick filter should be shown (typically: user is signed in). */
    showFavouritesFilter?: MaybeRefOrGetter<boolean>
}

const PRICE_RANGE_OPTIONS = ['budget', 'mid-range', 'premium'] as const
const SHIPPING_TIME_OPTIONS = ['same_day', 'next_day', 'several_days', 'several_weeks', 'months'] as const
const SHIP_FROM_OPTIONS = ['eu', 'china', 'us', 'canada'] as const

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
    clearAll: () => void
    hasActiveFilters: ComputedRef<boolean>
    activeFilterCount: ComputedRef<number>
    filterPayload: ComputedRef<StoreListFilterPayload>
    urlSyncFields: FilterUrlSyncField[]
} {
    const {t} = useI18n()

    const tagsEngine = createSetFacetEngine({urlKey: 'tags', buildPayload: containsField('tagIds')})
    const priceRangeEngine = createSetFacetEngine({urlKey: 'price', buildPayload: eqField('priceRange')})
    const shippingTimeEngine = createSetFacetEngine({urlKey: 'shipping', buildPayload: eqField('shippingTime')})
    const shipFromEngine = createSetFacetEngine({urlKey: 'shipFrom', buildPayload: eqField('shipFrom')})
    const quickFiltersEngine = createSetFacetEngine({
        urlKey: 'quick',
        buildPayload: selected => selected.has('favourites')
            ? buildFavouritesIdGroup([...toValue(options.favouriteIds ?? new Set<string>())])
            : null,
    })

    const engines: FacetEngine[] = [tagsEngine, priceRangeEngine, shippingTimeEngine, shipFromEngine, quickFiltersEngine]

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
                options: PRICE_RANGE_OPTIONS.map(value => ({
                    value,
                    label: priceRangeLabel(value),
                    icon: priceRangeIcon(value),
                })),
                selected: priceRangeEngine.selected,
                onToggle: priceRangeEngine.toggle,
            },
            {
                id: 'shippingTime',
                type: 'checkbox-group',
                domId: 'shipping-time',
                heading: t('stores.filterShippingTimeHeading'),
                options: SHIPPING_TIME_OPTIONS.map(value => ({
                    value,
                    label: shippingTimeLabel(value),
                    icon: shippingTimeIcon(value),
                })),
                selected: shippingTimeEngine.selected,
                onToggle: shippingTimeEngine.toggle,
            },
            {
                id: 'shipFrom',
                type: 'checkbox-group',
                domId: 'ship-from',
                heading: t('stores.filterShipFromHeading'),
                options: SHIP_FROM_OPTIONS.map(value => ({
                    value,
                    label: shipFromLabel(value),
                    icon: shipFromIcon(value),
                })),
                selected: shipFromEngine.selected,
                onToggle: shipFromEngine.toggle,
            },
        )

        return nextFacets
    })

    function clearAll() {
        clearFacetEngines(engines)
    }

    function priceRangeLabel(value: string) {
        const map: Record<string, string> = {
            budget: t('stores.filterPriceRangeBudget'),
            'mid-range': t('stores.filterPriceRangeMidRange'),
            premium: t('stores.filterPriceRangePremium'),
        }
        return map[value] ?? value
    }

    function priceRangeIcon(value: string) {
        const map: Record<string, string> = {
            budget: 'mdi:cash-minus',
            'mid-range': 'mdi:cash',
            premium: 'mdi:cash-plus',
        }
        return map[value] ?? 'mdi:cash'
    }

    function shippingTimeLabel(value: string) {
        const map: Record<string, string> = {
            same_day: t('stores.filterShippingTimeSameDay'),
            next_day: t('stores.filterShippingTimeNextDay'),
            several_days: t('stores.filterShippingTimeSeveralDays'),
            several_weeks: t('stores.filterShippingTimeSeveralWeeks'),
            months: t('stores.filterShippingTimeMonths'),
        }
        return map[value] ?? value
    }

    function shippingTimeIcon(value: string) {
        const map: Record<string, string> = {
            same_day: 'mdi:rocket-launch-outline',
            next_day: 'mdi:truck-fast-outline',
            several_days: 'mdi:truck-outline',
            several_weeks: 'mdi:clock-outline',
            months: 'mdi:calendar-clock-outline',
        }
        return map[value] ?? 'mdi:truck-outline'
    }

    function shipFromLabel(value: string) {
        const map: Record<string, string> = {
            eu: t('stores.filterShipFromEu'),
            china: t('stores.filterShipFromChina'),
            us: t('stores.filterShipFromUs'),
            canada: t('stores.filterShipFromCanada'),
        }
        return map[value] ?? value
    }

    function shipFromIcon(value: string) {
        const map: Record<string, string> = {
            eu: 'circle-flags:eu',
            china: 'circle-flags:cn',
            us: 'circle-flags:us',
            canada: 'circle-flags:ca',
        }
        return map[value] ?? 'mdi:map-marker-outline'
    }

    return {
        facets,
        clearAll,
        hasActiveFilters,
        activeFilterCount,
        filterPayload,
        urlSyncFields,
    }
}
