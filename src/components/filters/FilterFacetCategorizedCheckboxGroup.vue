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
    <div v-for="group in groups" :key="groupKey(group)" class="mb-4 last:mb-0">
      <div class="flex items-center justify-between gap-2 mb-1">
        <button
            :aria-expanded="!isGroupCollapsed(groupKey(group))"
            :aria-controls="groupPanelId(group)"
            class="flex items-center gap-1 min-w-0 bg-transparent border-0 p-0 m-0 cursor-pointer text-inherit text-left"
            type="button"
            @click="toggleGroupCollapsed(groupKey(group))"
        >
          <v-icon size="16">
            {{ isGroupCollapsed(groupKey(group)) ? 'mdi:chevron-right' : 'mdi:chevron-down' }}
          </v-icon>
          <h4 class="mb-1 text-[0.75rem] font-semibold uppercase tracking-[0.04em] text-on-surface/60">{{ group.name }}</h4>
        </button>

        <label class="flex items-center shrink-0" :title="group.selectAllLabel ?? group.name">
          <input
              :ref="(el) => applyIndeterminate(el as Element | null, group)"
              :checked="groupSelectionState(group) === 'all'"
              class="size-4 cursor-pointer accent-primary"
              type="checkbox"
              @change="toggleGroupSelection(group)"
          />
          <span class="sr-only">{{ group.selectAllLabel ?? group.name }}</span>
        </label>
      </div>

      <div
          v-show="!isGroupCollapsed(groupKey(group))"
          :id="groupPanelId(group)"
          :aria-label="group.name"
          class="flex flex-col gap-1"
          role="group"
      >
        <label
            v-for="option in group.options"
            :key="option.value"
            class="flex min-h-6 items-center gap-2 rounded-[2px] px-1 py-[0.35rem] text-[0.875rem] cursor-pointer hover:bg-surface"
        >
          <input
              :checked="selected.has(option.value)"
              class="size-[18px] shrink-0 cursor-pointer accent-primary"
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
