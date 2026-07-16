import {computed, ref, type ComputedRef, type Ref} from 'vue'

export type TipFilterFacet = 'tag' | 'timeRequired' | 'budgetImpact' | 'safetyWarning'
export type TipListFilterPayload = Record<string, any>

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
export function useTipFilters(): {
    selectedTagIds: Ref<Set<string>>
    maxSkillLevel: Ref<number | null>
    selectedTimeRequired: Ref<Set<string>>
    selectedBudgetImpact: Ref<Set<string>>
    selectedSafetyWarnings: Ref<Set<string>>
    toggleFilter: (facet: TipFilterFacet, value: string) => void
    setTagsSelected: (tagIds: string[], selected: boolean) => void
    setMaxSkillLevel: (level: number | null) => void
    clearAll: () => void
    hasActiveFilters: ComputedRef<boolean>
    filterPayload: ComputedRef<TipListFilterPayload>
} {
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

    return {
        selectedTagIds,
        maxSkillLevel,
        selectedTimeRequired,
        selectedBudgetImpact,
        selectedSafetyWarnings,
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
