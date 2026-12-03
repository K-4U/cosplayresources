import {computed, toValue, type ComputedRef, type MaybeRefOrGetter, type Ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {skillLevelIcon} from '@/modules/tips/utils/skillLevel'
import type {FilterFacetConfig} from '@/composables/filterFacets'
import {
    buildFavouritesIdGroup,
    clearFacetEngines,
    combineFacetActive,
    combineFacetPayloads,
    containsField,
    createNumberFacetEngine,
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
import type {TipTagCategoryGroup} from '@/modules/tips/composables/useTipTagCategories'

export type TipListFilterPayload = Record<string, any>

export interface UseTipFiltersOptions {
    tagCategories?: ComputedRef<TipTagCategoryGroup[]>
    /** IDs of tips the current user has favourited — powers the "Favourites" quick filter. */
    favouriteIds?: MaybeRefOrGetter<ReadonlySet<string>>
    /** Whether the "Favourites" quick filter should be shown (typically: user is signed in). */
    showFavouritesFilter?: MaybeRefOrGetter<boolean>
    /** Current signed-in user's id — powers the "My Tips" quick filter. */
    currentUserId?: MaybeRefOrGetter<string | null | undefined>
}

const TIME_REQUIRED_OPTIONS = ['short', 'medium', 'long'] as const
const BUDGET_IMPACT_OPTIONS = ['saves_money', 'cheap', 'average', 'investment'] as const
const SAFETY_WARNING_OPTIONS = [
    'respirator_required',
    'well_ventilated',
    'skin_irritant',
    'fire_hazard',
    'eye_skin_protection',
    'sharp_tools',
] as const

/**
 * Tip list filter state for the public tips index.
 *
 * `maxSkillLevel` is a single threshold (not a multi-select set) — the UI presents it as a list of
 * the five skill levels meaning "show tips at or below this skill level", using the same icons and
 * labels as SkillLevelDisplay/SkillLevelInput.
 *
 * `safetyWarnings` is a free-form string array on `Tip`, so this composable treats safety-warning
 * filtering as exact string matching against known warning values surfaced by the UI.
 *
 * Amplify Data docs confirm top-level `or: [...]` groups for `list({filter})` queries.
 * This composable assumes the same GraphQL-style filter input also supports `and: [...]`, which is
 * how multiple OR groups are combined across facets without losing AND semantics between facets.
 *
 * Each facet's reactive state/query-building logic lives in a `FacetEngine` (see
 * `filterFacetEngine.ts`) — `hasActiveFilters`, `filterPayload`, `clearAll` and the URL-sync field
 * list are all generic reductions over the engine list, rather than one hand-written case per field.
 */
export function useTipFilters(options: UseTipFiltersOptions = {}): {
    isViewingMine: ComputedRef<boolean>
    /** The quick filters (`favourites`, `mine`): the page's actions toggle them. */
    quickFilters: Pick<SetFacetEngine, 'selected' | 'toggle'>
    facets: ComputedRef<FilterFacetConfig[]>
    /** Free-text search, matched in the browser (see `tipMatchesSearch`). */
    search: Ref<string>
    clearAll: () => void
    hasActiveFilters: ComputedRef<boolean>
    activeFilterCount: ComputedRef<number>
    filterPayload: ComputedRef<TipListFilterPayload>
    urlSyncFields: FilterUrlSyncField[]
} {
    const {t} = useI18n()

    const tagsEngine = createSetFacetEngine({urlKey: 'tags', buildPayload: containsField('tagIds')})
    const skillLevelEngine = createNumberFacetEngine({
        urlKey: 'skill',
        buildPayload: value => ({skillLevel: {le: value}}),
    })
    const timeRequiredEngine = createSetFacetEngine({urlKey: 'time', buildPayload: eqField('timeRequired')})
    const budgetImpactEngine = createSetFacetEngine({urlKey: 'budget', buildPayload: eqField('budgetImpact')})
    const safetyWarningsEngine = createSetFacetEngine({urlKey: 'safety', buildPayload: containsField('safetyWarnings')})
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

    const searchEngine = createTextFacetEngine({urlKey: 'q'})

    const isViewingMine = computed(() => quickFiltersEngine.selected.value.has('mine'))

    const engines: FacetEngine[] = [
        searchEngine,
        tagsEngine,
        skillLevelEngine,
        timeRequiredEngine,
        budgetImpactEngine,
        safetyWarningsEngine,
        quickFiltersEngine,
    ]

    const hasActiveFilters = computed(() => combineFacetActive(engines))
    const activeFilterCount = computed(() => sumFacetCounts(engines))
    const filterPayload = computed<TipListFilterPayload>(() => combineFacetPayloads(engines))
    const urlSyncFields = facetEnginesToUrlSyncFields(engines)

    const facets = computed<FilterFacetConfig[]>(() => {
        const nextFacets: FilterFacetConfig[] = []

        if (toValue(options.showFavouritesFilter)) {
            nextFacets.push({
                id: 'quickFilters',
                type: 'checkbox-group',
                domId: 'quick-filters',
                heading: t('tips.filterQuickFiltersHeading'),
                headingIcon: 'mdi:tune-variant',
                presentation: 'rows',
                openOnSmallScreens: true,
                options: [
                    {value: 'favourites', label: t('tips.filterFavourites'), icon: 'mdi:heart'},
                    {value: 'mine', label: t('tips.filterMyTips'), icon: 'mdi:account'},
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
                heading: t('tips.filterTagsHeading'),
                headingIcon: 'mdi:tag-multiple',
                groups: options.tagCategories.value.map(category => ({
                    id: category.id,
                    name: category.id === null ? t('tips.filterUncategorized') : category.name,
                    options: category.tags.map(tag => ({
                        value: tag.id,
                        label: tag.name ?? tag.id,
                    })),
                    selectAllLabel: t('tips.filterSelectAllInCategory', {category: category.name}),
                })),
                selected: tagsEngine.selected,
                onToggle: tagsEngine.toggle,
                onSetGroupSelected: tagsEngine.setSelected,
            })
        }

        nextFacets.push(
            {
                id: 'skillLevel',
                type: 'max-level',
                domId: 'skill',
                heading: t('tips.filterSkillLevelHeading'),
                headingIcon: 'mdi:gauge',
                options: [1, 2, 3, 4, 5].map(level => ({
                    value: String(level),
                    label: t(`tips.skillLevel${level}`),
                    icon: skillLevelIcon(level),
                })),
                value: skillLevelEngine.value,
                onSetValue: skillLevelEngine.setValue,
                labelForValue: skillLevelLabel,
            },
            {
                id: 'timeRequired',
                type: 'checkbox-group',
                domId: 'time',
                heading: t('tips.filterTimeRequiredHeading'),
                headingIcon: 'mdi:clock-outline',
                options: TIME_REQUIRED_OPTIONS.map(value => ({
                    value,
                    label: timeLabel(value),
                })),
                selected: timeRequiredEngine.selected,
                onToggle: timeRequiredEngine.toggle,
            },
            {
                id: 'budgetImpact',
                type: 'checkbox-group',
                domId: 'budget',
                heading: t('tips.filterBudgetImpactHeading'),
                headingIcon: 'mdi:wallet-outline',
                options: BUDGET_IMPACT_OPTIONS.map(value => ({
                    value,
                    label: budgetLabel(value),
                    icon: budgetIcon(value),
                })),
                selected: budgetImpactEngine.selected,
                onToggle: budgetImpactEngine.toggle,
            },
            {
                id: 'safetyWarnings',
                type: 'checkbox-group',
                domId: 'safety',
                heading: t('tips.filterSafetyWarningsHeading'),
                headingIcon: 'mdi:alert-outline',
                presentation: 'list',
                excludeFromChips: true,
                options: SAFETY_WARNING_OPTIONS.map(value => ({
                    value,
                    label: safetyWarningLabel(value),
                    icon: safetyWarningIcon(value),
                })),
                selected: safetyWarningsEngine.selected,
                onToggle: safetyWarningsEngine.toggle,
            },
        )

        return nextFacets
    })

    function clearAll() {
        clearFacetEngines(engines)
    }

    function skillLevelLabel(value: number) {
        return t('tips.filterSkillLevelUpTo', {level: t(`tips.skillLevel${value}`)})
    }

    function timeLabel(value: string) {
        const map: Record<string, string> = {
            short: t('tips.timeShort'),
            medium: t('tips.timeMedium'),
            long: t('tips.timeLong'),
        }
        return map[value] ?? value
    }

    function budgetLabel(value: string) {
        const map: Record<string, string> = {
            saves_money: t('tips.budgetSavesMoney'),
            cheap: t('tips.budgetCheap'),
            average: t('tips.budgetAverage'),
            investment: t('tips.budgetInvestment'),
        }
        return map[value] ?? value
    }

    function budgetIcon(value: string) {
        const map: Record<string, string> = {
            saves_money: 'mdi:cash-plus',
            cheap: 'mdi:currency-usd-off',
            average: 'mdi:currency-usd',
            investment: 'mdi:trending-up',
        }
        return map[value] ?? 'mdi:currency-usd'
    }

    function safetyWarningIcon(value: string) {
        const map: Record<string, string> = {
            respirator_required: 'mdi:face-mask',
            well_ventilated: 'mdi:weather-windy',
            skin_irritant: 'mdi:alert-decagram-outline',
            fire_hazard: 'mdi:fire',
            eye_skin_protection: 'mdi:glasses',
            sharp_tools: 'mdi:content-cut',
        }
        return map[value] ?? 'mdi:alert-outline'
    }

    function safetyWarningLabel(value: string) {
        const map: Record<string, string> = {
            respirator_required: t('tips.safetyRespirator'),
            well_ventilated: t('tips.safetyVentilated'),
            skin_irritant: t('tips.safetySkinIrritant'),
            fire_hazard: t('tips.safetyFireHazard'),
            eye_skin_protection: t('tips.safetyEyeSkin'),
            sharp_tools: t('tips.safetySharpTools'),
        }
        return map[value] ?? value
    }

    return {
        isViewingMine,
        quickFilters: quickFiltersEngine,
        facets,
        search: searchEngine.value,
        clearAll,
        hasActiveFilters,
        activeFilterCount,
        filterPayload,
        urlSyncFields,
    }
}

/**
 * Builds an `owner`-matching filter group for the "My Tips" quick filter. Falls back to the same
 * sentinel-id pattern as favourites if, for whatever reason, no signed-in user id is available —
 * the filter is only ever shown to signed-in users, so this is a defensive no-match fallback.
 */
function buildOwnerGroup(ownerId: string | null | undefined): FilterGroup {
    return {owner: {eq: ownerId ?? '00000000-0000-0000-0000-000000000000'}}
}
