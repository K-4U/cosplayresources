<script setup lang="ts">
import {watch} from 'vue'
import {useDisplay} from 'vuetify'
import FilterFacetCategorizedCheckboxGroup from '@/components/filters/FilterFacetCategorizedCheckboxGroup.vue'
import FilterFacetCheckboxGroup from '@/components/filters/FilterFacetCheckboxGroup.vue'
import FilterFacetMaxLevel from '@/components/filters/FilterFacetMaxLevel.vue'
import FilterFacetSection from '@/components/filters/FilterFacetSection.vue'
import type {FilterFacetConfig} from '@/composables/filterFacets'
import {useCollapsibleSections} from '@/composables/useCollapsibleSections'

const props = defineProps<{
  facets: FilterFacetConfig[]
}>()

const {lgAndUp} = useDisplay()

// On small screens the filter panel starts folded, so it stays short; only the sections that ask for it stay open.
const {isCollapsed, toggle, reset} = useCollapsibleSections({
  collapsedByDefault: key => !lgAndUp.value && !props.facets.find(facet => facet.id === key)?.openOnSmallScreens,
})

// A different default (e.g. rotating a tablet) starts over, so earlier toggles don't flip the other way.
watch(lgAndUp, reset)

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

      <slot
          v-else-if="facet.type === 'custom'"
          :name="`facet-${facet.id}`"
          :collapsed="sectionProps.collapsed"
          :panel-id="sectionProps.panelId"
      />

      <FilterFacetMaxLevel
          v-else
          :collapsed="sectionProps.collapsed"
          :facet="facet"
          :panel-id="sectionProps.panelId"
      />
    </template>
  </FilterFacetSection>
</template>
