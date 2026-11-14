<script setup lang="ts">
import {computed, toValue} from 'vue'
import {useCollapsibleSections} from '@/composables/useCollapsibleSections'
import type {
  CategorizedCheckboxGroupFacetConfig,
  CategorizedFilterFacetOptionGroup,
} from '@/composables/filterFacets'

const props = defineProps<{
  facet: CategorizedCheckboxGroupFacetConfig
  panelId: string
  sectionIdBase: string
  collapsed: boolean
}>()

const {isCollapsed: isGroupCollapsed, toggle: toggleGroupCollapsed} = useCollapsibleSections()

const groups = computed(() => toValue(props.facet.groups))
const selected = computed(() => toValue(props.facet.selected))

function groupKey(group: CategorizedFilterFacetOptionGroup): string {
  return group.id ?? 'uncategorized'
}

function groupSelectionState(group: CategorizedFilterFacetOptionGroup): 'all' | 'some' | 'none' {
  if (group.options.length === 0) return 'none'

  const selectedCount = group.options.filter(option => selected.value.has(option.value)).length

  if (selectedCount === 0) return 'none'
  if (selectedCount === group.options.length) return 'all'

  return 'some'
}

function groupPanelId(group: CategorizedFilterFacetOptionGroup): string {
  return `${props.sectionIdBase}-cat-${groupKey(group)}`
}

function toggleGroupSelection(group: CategorizedFilterFacetOptionGroup) {
  props.facet.onSetGroupSelected(
      group.options.map(option => option.value),
      groupSelectionState(group) !== 'all',
  )
}

function applyIndeterminate(el: Element | null, group: CategorizedFilterFacetOptionGroup) {
  if (el instanceof HTMLInputElement) {
    el.indeterminate = groupSelectionState(group) === 'some'
  }
}
</script>

<template>
  <div v-show="!collapsed" :id="panelId">
    <div v-for="group in groups" :key="groupKey(group)" class="filter-drawer__subgroup">
      <div class="filter-drawer__subgroup-header">
        <button
            :aria-expanded="!isGroupCollapsed(groupKey(group))"
            :aria-controls="groupPanelId(group)"
            class="filter-drawer__subgroup-toggle"
            type="button"
            @click="toggleGroupCollapsed(groupKey(group))"
        >
          <v-icon size="16">
            {{ isGroupCollapsed(groupKey(group)) ? 'mdi:chevron-right' : 'mdi:chevron-down' }}
          </v-icon>
          <h4>{{ group.name }}</h4>
        </button>

        <label class="filter-category-select-all" :title="group.selectAllLabel ?? group.name">
          <input
              :ref="(el) => applyIndeterminate(el as Element | null, group)"
              :checked="groupSelectionState(group) === 'all'"
              type="checkbox"
              @change="toggleGroupSelection(group)"
          />
          <span class="d-sr-only">{{ group.selectAllLabel ?? group.name }}</span>
        </label>
      </div>

      <div
          v-show="!isGroupCollapsed(groupKey(group))"
          :id="groupPanelId(group)"
          :aria-label="group.name"
          class="filter-checkbox-list"
          role="group"
      >
        <label v-for="option in group.options" :key="option.value" class="filter-checkbox-row">
          <input
              :checked="selected.has(option.value)"
              type="checkbox"
              @change="facet.onToggle(option.value)"
          />
          <v-icon v-if="option.icon" size="16">{{ option.icon }}</v-icon>
          <span>{{ option.label }}</span>
        </label>
      </div>
    </div>
  </div>
</template>
