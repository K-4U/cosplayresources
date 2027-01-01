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

/** The browser can't color the outline of its own checkbox, so an empty one is drawn here. Ticked, it is the browser's again. */
const COLORED_OUTLINE = 'not-checked:not-indeterminate:appearance-none not-checked:not-indeterminate:rounded-[3px] not-checked:not-indeterminate:border-2 not-checked:not-indeterminate:border-solid'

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
    <div v-for="group in groups" :key="groupKey(group)" class="mb-3.5 last:mb-0">
      <div class="mb-1.5 flex items-center justify-between gap-2">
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
          <h4 :class="groupSelectionState(group) === 'all' ? 'text-primary' : 'text-on-surface/90'" class="m-0 text-[11px] leading-4 font-bold uppercase tracking-wide">{{ group.name }}</h4>
        </button>

        <label class="flex items-center shrink-0" :title="group.selectAllLabel ?? group.name">
          <input
              :ref="(el) => applyIndeterminate(el as Element | null, group)"
              :checked="groupSelectionState(group) === 'all'"
              :style="{accentColor: group.color, borderColor: group.color}"
              :class="{[COLORED_OUTLINE]: group.color}"
              class="size-3.5 cursor-pointer accent-primary"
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
          class="flex flex-col gap-1 pl-3"
          role="group"
      >
        <label
            v-for="option in group.options"
            :key="option.value"
            :class="selected.has(option.value) ? 'font-medium text-primary' : 'text-on-surface/80 hover:text-on-surface'"
            class="flex cursor-pointer items-center gap-2 text-xs leading-4"
        >
          <input
              :checked="selected.has(option.value)"
              :style="{accentColor: option.color, borderColor: option.color}"
              :class="{[COLORED_OUTLINE]: option.color}"
              class="size-3.5 shrink-0 cursor-pointer accent-primary"
              type="checkbox"
              @change="facet.onToggle(option.value)"
          />
          <v-icon v-if="option.icon" size="14">{{ option.icon }}</v-icon>
          <span>{{ option.label }}</span>
        </label>
      </div>
    </div>
  </div>
</template>
