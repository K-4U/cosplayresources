import {computed, toValue, type ComputedRef, type MaybeRefOrGetter} from 'vue'

export type ActiveFilterChip = {
    key: string
    label: string
    icon?: string
    remove: () => void
}

export interface FilterFacetDefinition {
    id: string
    /** Currently active chips for this one facet (0, 1, or many — e.g. a multi-select facet can have several). */
    chips: ComputedRef<ActiveFilterChip[]>
}

export interface FilterFacetOption {
    value: string
    label: string
    icon?: string
}

export interface CategorizedFilterFacetOptionGroup {
    id: string | null
    name: string
    options: FilterFacetOption[]
    selectAllLabel?: string
}

interface FilterFacetConfigBase {
    id: string
    heading: string
    /** Icon shown next to the section heading (e.g. `mdi:tag-multiple`). */
    headingIcon?: string
    /** Stable DOM id fragment for aria-controls / aria-labelledby. Falls back to `id`. */
    domId?: string
    excludeFromChips?: boolean
}

export interface CheckboxGroupFacetConfig extends FilterFacetConfigBase {
    type: 'checkbox-group'
    /** `pills` = wrapped chips, `list` = checkbox rows, `rows` = full-width toggle rows, `segmented` = one equal-width button group (2-4 short options). */
    presentation?: 'pills' | 'list' | 'rows' | 'segmented'
    options: MaybeRefOrGetter<FilterFacetOption[]>
    selected: MaybeRefOrGetter<ReadonlySet<string>>
    onToggle: (value: string) => void
}

export interface CategorizedCheckboxGroupFacetConfig extends FilterFacetConfigBase {
    type: 'categorized-checkbox-group'
    groups: MaybeRefOrGetter<CategorizedFilterFacetOptionGroup[]>
    selected: MaybeRefOrGetter<ReadonlySet<string>>
    onToggle: (value: string) => void
    onSetGroupSelected: (values: string[], selected: boolean) => void
}

export interface MaxRatingFacetConfig extends FilterFacetConfigBase {
    type: 'max-rating'
    value: MaybeRefOrGetter<number | null>
    onSetValue: (value: number | null) => void
    /**
     * Human-readable label for the selected threshold, reused for both the inline caption
     * below the stars and the active-filter chip text.
     */
    labelForValue?: (value: number) => string
}

export type FilterFacetConfig
    = CheckboxGroupFacetConfig
    | CategorizedCheckboxGroupFacetConfig
    | MaxRatingFacetConfig

export function combineFacetChips(facets: FilterFacetDefinition[]): ComputedRef<ActiveFilterChip[]> {
    return computed(() => facets.flatMap(facet => facet.chips.value))
}

export function facetConfigToDefinition(facet: FilterFacetConfig): FilterFacetDefinition {
    return {
        id: facet.id,
        chips: computed(() => getFacetConfigChips(facet)),
    }
}

export function facetConfigsToDefinitions(facets: FilterFacetConfig[]): FilterFacetDefinition[] {
    return facets.map(facetConfigToDefinition)
}

export function getFacetConfigChips(facet: FilterFacetConfig): ActiveFilterChip[] {
    if (facet.excludeFromChips) return []

    switch (facet.type) {
        case 'checkbox-group':
            return buildCheckboxFacetChips(facet, toValue(facet.options))
        case 'categorized-checkbox-group':
            return buildCheckboxFacetChips(facet, toValue(facet.groups).flatMap(group => group.options))
        case 'max-rating': {
            const value = toValue(facet.value)

            if (value === null) return []

            return [{
                key: `${facet.id}-${value}`,
                label: facet.labelForValue?.(value) ?? String(value),
                icon: facet.headingIcon,
                remove: () => facet.onSetValue(null),
            }]
        }
    }
}

function buildCheckboxFacetChips(
    facet: CheckboxGroupFacetConfig | CategorizedCheckboxGroupFacetConfig,
    options: FilterFacetOption[],
): ActiveFilterChip[] {
    const selected = toValue(facet.selected)
    const labelsByValue = new Map(options.map(option => [option.value, option.label]))

    return [...selected].map(value => ({
        key: `${facet.id}-${value}`,
        label: labelsByValue.get(value) ?? value,
        icon: facet.headingIcon,
        remove: () => facet.onToggle(value),
    }))
}
