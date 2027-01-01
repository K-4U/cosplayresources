import {computed, toValue, type ComputedRef, type MaybeRefOrGetter} from 'vue'

export type ActiveFilterChip = {
    key: string
    label: string
    icon?: string
    color?: string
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
    /** Words on the active-filter chip, where the group around the option is not visible. */
    chipLabel?: string
    /** Fills the whole active-filter chip, and colors the option's checkbox. */
    color?: string
}

export interface CategorizedFilterFacetOptionGroup {
    id: string | null
    name: string
    options: FilterFacetOption[]
    selectAllLabel?: string
    /** Color of the "select all" checkbox. */
    color?: string
}

interface FilterFacetConfigBase {
    id: string
    heading: string
    /** Icon shown next to the section heading (e.g. `mdi:tag-multiple`). */
    headingIcon?: string
    /** Stable DOM id fragment for aria-controls / aria-labelledby. Falls back to `id`. */
    domId?: string
    excludeFromChips?: boolean
    /** Stays open when the filter panel starts folded on small screens. */
    openOnSmallScreens?: boolean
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

export interface MaxLevelFacetConfig extends FilterFacetConfigBase {
    type: 'max-level'
    /** The selectable levels, lowest first; `value` is the level number as a string. Picking one shows everything up to it. */
    options: MaybeRefOrGetter<FilterFacetOption[]>
    value: MaybeRefOrGetter<number | null>
    onSetValue: (value: number | null) => void
    /**
     * Human-readable label for the selected threshold, reused for both the inline caption
     * below the options and the active-filter chip text.
     */
    labelForValue?: (value: number) => string
}

/**
 * A section whose body the page draws itself (the `facet-<id>` slot of `FilterableResourceLayout`): same heading, fold and
 * place in the list as the other facets. It has no chips of its own: the page adds them.
 */
export interface CustomFacetConfig extends FilterFacetConfigBase {
    type: 'custom'
}

export type FilterFacetConfig
    = CheckboxGroupFacetConfig
    | CategorizedCheckboxGroupFacetConfig
    | MaxLevelFacetConfig
    | CustomFacetConfig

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
        case 'custom':
            return []
        case 'checkbox-group':
            return buildCheckboxFacetChips(facet, toValue(facet.options))
        case 'categorized-checkbox-group':
            return buildCheckboxFacetChips(facet, toValue(facet.groups).flatMap(group => group.options))
        case 'max-level': {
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
    const optionsByValue = new Map(options.map(option => [option.value, option]))

    // An option's own icon (as shown in the filter panel) wins over the section's heading icon.
    return [...selected].map(value => ({
        key: `${facet.id}-${value}`,
        label: optionsByValue.get(value)?.chipLabel ?? optionsByValue.get(value)?.label ?? value,
        icon: optionsByValue.get(value)?.icon ?? facet.headingIcon,
        color: optionsByValue.get(value)?.color,
        remove: () => facet.onToggle(value),
    }))
}
