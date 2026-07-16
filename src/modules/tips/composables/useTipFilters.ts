import {computed, ref, type ComputedRef, type Ref} from 'vue'
import {useI18n} from 'vue-i18n'
import type {FilterFacetConfig} from '@/composables/filterFacets'
import type {TipTagCategoryGroup} from '@/modules/tips/composables/useTipTagCategories'

export type TipFilterFacet = 'tag' | 'timeRequired' | 'budgetImpact' | 'safetyWarning'
export type TipListFilterPayload = Record<string, any>

export interface UseTipFiltersOptions {
    tagCategories?: ComputedRef<TipTagCategoryGroup[]>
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
 * `maxSkillLevel` is a single threshold (not a multi-select set) — the UI presents it as a star
 * rating meaning "show tips at or below this skill level", matching how skill level is displayed
 * elsewhere (SkillLevelDisplay/SkillLevelInput use the same 1-5 star scale).
 *
 * `safetyWarnings` is a free-form string array on `Tip`, so this composable treats safety-warning
 * filtering as exact string matching against known warning values surfaced by the UI.
 *
 * Amplify Data docs confirm top-level `or: [...]` groups for `list({filter})` queries.
 * This composable assumes the same GraphQL-style filter input also supports `and: [...]`, which is
 * how multiple OR groups are combined across facets without losing AND semantics between facets.
 */
export function useTipFilters(options: UseTipFiltersOptions = {}): {
    selectedTagIds: Ref<Set<string>>
    maxSkillLevel: Ref<number | null>
    selectedTimeRequired: Ref<Set<string>>
    selectedBudgetImpact: Ref<Set<string>>
    selectedSafetyWarnings: Ref<Set<string>>
    facets: ComputedRef<FilterFacetConfig[]>
    toggleFilter: (facet: TipFilterFacet, value: string) => void
    setTagsSelected: (tagIds: string[], selected: boolean) => void
    setMaxSkillLevel: (level: number | null) => void
    clearAll: () => void
    hasActiveFilters: ComputedRef<boolean>
    filterPayload: ComputedRef<TipListFilterPayload>
} {
    const {t} = useI18n()
    const selectedTagIds = ref(new Set<string>())
    const maxSkillLevel = ref<number | null>(null)
    const selectedTimeRequired = ref(new Set<string>())
    const selectedBudgetImpact = ref(new Set<string>())
    const selectedSafetyWarnings = ref(new Set<string>())

    const hasActiveFilters = computed(() =>
        selectedTagIds.value.size > 0
        || maxSkillLevel.value !== null
        || selectedTimeRequired.value.size > 0
        || selectedBudgetImpact.value.size > 0
        || selectedSafetyWarnings.value.size > 0,
    )

    const filterPayload = computed<TipListFilterPayload>(() => {
        const groups = [
            buildContainsGroup('tagIds', [...selectedTagIds.value]),
            maxSkillLevel.value !== null ? {skillLevel: {le: maxSkillLevel.value}} : null,
            buildEqGroup('timeRequired', [...selectedTimeRequired.value]),
            buildEqGroup('budgetImpact', [...selectedBudgetImpact.value]),
            buildContainsGroup('safetyWarnings', [...selectedSafetyWarnings.value]),
        ].filter(Boolean) as TipListFilterPayload[]

        if (groups.length === 0) return {}
        if (groups.length === 1) return groups[0]

        return {and: groups}
    })

    const facets = computed<FilterFacetConfig[]>(() => {
        const nextFacets: FilterFacetConfig[] = []

        if (options.tagCategories) {
            nextFacets.push({
                id: 'tags',
                type: 'categorized-checkbox-group',
                domId: 'tags',
                heading: t('tips.filterTagsHeading'),
                groups: options.tagCategories.value.map(category => ({
                    id: category.id,
                    name: category.id === null ? t('tips.filterUncategorized') : category.name,
                    options: category.tags.map(tag => ({
                        value: tag.id,
                        label: tag.name ?? tag.id,
                    })),
                    selectAllLabel: t('tips.filterSelectAllInCategory', {category: category.name}),
                })),
                selected: selectedTagIds,
                onToggle: value => toggleFilter('tag', value),
                onSetGroupSelected: setTagsSelected,
            })
        }

        nextFacets.push(
            {
                id: 'skillLevel',
                type: 'max-rating',
                domId: 'skill',
                heading: t('tips.filterSkillLevelHeading'),
                value: maxSkillLevel,
                onSetValue: setMaxSkillLevel,
                labelForValue: skillLevelLabel,
            },
            {
                id: 'timeRequired',
                type: 'checkbox-group',
                domId: 'time',
                heading: t('tips.filterTimeRequiredHeading'),
                options: TIME_REQUIRED_OPTIONS.map(value => ({
                    value,
                    label: timeLabel(value),
                })),
                selected: selectedTimeRequired,
                onToggle: value => toggleFilter('timeRequired', value),
            },
            {
                id: 'budgetImpact',
                type: 'checkbox-group',
                domId: 'budget',
                heading: t('tips.filterBudgetImpactHeading'),
                options: BUDGET_IMPACT_OPTIONS.map(value => ({
                    value,
                    label: budgetLabel(value),
                    icon: budgetIcon(value),
                })),
                selected: selectedBudgetImpact,
                onToggle: value => toggleFilter('budgetImpact', value),
            },
            {
                id: 'safetyWarnings',
                type: 'checkbox-group',
                domId: 'safety',
                heading: t('tips.filterSafetyWarningsHeading'),
                presentation: 'list',
                excludeFromChips: true,
                options: SAFETY_WARNING_OPTIONS.map(value => ({
                    value,
                    label: safetyWarningLabel(value),
                    icon: safetyWarningIcon(value),
                })),
                selected: selectedSafetyWarnings,
                onToggle: value => toggleFilter('safetyWarning', value),
            },
        )

        return nextFacets
    })

    function toggleFilter(facet: TipFilterFacet, value: string) {
        switch (facet) {
            case 'tag':
                toggleSetValue(selectedTagIds, value)
                return
            case 'timeRequired':
                toggleSetValue(selectedTimeRequired, value)
                return
            case 'budgetImpact':
                toggleSetValue(selectedBudgetImpact, value)
                return
            case 'safetyWarning':
                toggleSetValue(selectedSafetyWarnings, value)
                return
        }
    }

    function setMaxSkillLevel(level: number | null) {
        maxSkillLevel.value = level
    }

    function setTagsSelected(tagIds: string[], selected: boolean) {
        const next = new Set(selectedTagIds.value)

        for (const tagId of tagIds) {
            if (selected) {
                next.add(tagId)
            } else {
                next.delete(tagId)
            }
        }

        selectedTagIds.value = next
    }

    function clearAll() {
        selectedTagIds.value = new Set()
        maxSkillLevel.value = null
        selectedTimeRequired.value = new Set()
        selectedBudgetImpact.value = new Set()
        selectedSafetyWarnings.value = new Set()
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
        selectedTagIds,
        maxSkillLevel,
        selectedTimeRequired,
        selectedBudgetImpact,
        selectedSafetyWarnings,
        facets,
        toggleFilter,
        setTagsSelected,
        setMaxSkillLevel,
        clearAll,
        hasActiveFilters,
        filterPayload,
    }
}

function toggleSetValue<T>(target: Ref<Set<T>>, value: T) {
    const next = new Set(target.value)

    if (next.has(value)) {
        next.delete(value)
    } else {
        next.add(value)
    }

    target.value = next
}

function buildEqGroup(field: string, values: Array<string | number>) {
    if (values.length === 0) return null
    if (values.length === 1) return {[field]: {eq: values[0]}}

    return {
        or: values.map(value => ({[field]: {eq: value}})),
    }
}

function buildContainsGroup(field: string, values: string[]) {
    if (values.length === 0) return null
    if (values.length === 1) return {[field]: {contains: values[0]}}

    return {
        or: values.map(value => ({[field]: {contains: value}})),
    }
}
