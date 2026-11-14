<script setup lang="ts">
import FilterFacetCategorizedCheckboxGroup from '@/components/filters/FilterFacetCategorizedCheckboxGroup.vue'
import FilterFacetCheckboxGroup from '@/components/filters/FilterFacetCheckboxGroup.vue'
import FilterFacetMaxRating from '@/components/filters/FilterFacetMaxRating.vue'
import FilterFacetSection from '@/components/filters/FilterFacetSection.vue'
import type {FilterFacetConfig} from '@/composables/filterFacets'
import {useCollapsibleSections} from '@/composables/useCollapsibleSections'

defineProps<{
  facets: FilterFacetConfig[]
}>()

const {isCollapsed, toggle} = useCollapsibleSections()

function facetDomId(facet: FilterFacetConfig): string {
  return facet.domId ?? facet.id
}
</script>

<template>
  <FilterFacetSection
      v-for="facet in facets"
      :key="facet.id"
      :collapsed="isCollapsed(facet.id)"
      :facet-id="facetDomId(facet)"
      :heading="facet.heading"
      :heading-icon="facet.headingIcon"
      @toggle="toggle(facet.id)"
  >
    <template #default="sectionProps">
      <FilterFacetCheckboxGroup
          v-if="facet.type === 'checkbox-group'"
          :collapsed="sectionProps.collapsed"
          :facet="facet"
          :panel-id="sectionProps.panelId"
      />

      <FilterFacetCategorizedCheckboxGroup
          v-else-if="facet.type === 'categorized-checkbox-group'"
          :collapsed="sectionProps.collapsed"
          :facet="facet"
          :panel-id="sectionProps.panelId"
          :section-id-base="sectionProps.idBase"
      />

      <FilterFacetMaxRating
          v-else
          :collapsed="sectionProps.collapsed"
          :facet="facet"
          :panel-id="sectionProps.panelId"
      />
    </template>
  </FilterFacetSection>
</template>
