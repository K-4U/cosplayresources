<script setup lang="ts">
import {computed, toValue} from 'vue'
import type {MaxLevelFacetConfig} from '@/composables/filterFacets'

const props = defineProps<{
  facet: MaxLevelFacetConfig
  panelId: string
  collapsed: boolean
}>()

const options = computed(() => toValue(props.facet.options))
const value = computed(() => toValue(props.facet.value))

/** Picking the chosen level again clears the filter. */
function toggle(optionValue: string) {
  const level = Number(optionValue)
  props.facet.onSetValue(level === value.value ? null : level)
}
</script>

<template>
  <div
      v-show="!collapsed"
      :id="panelId"
      :aria-label="facet.heading"
      class="flex flex-col gap-0.5"
      role="group"
  >
    <label
        v-for="option in options"
        :key="option.value"
        class="flex min-h-6 cursor-pointer items-center gap-2 rounded-md px-1 py-1.5 text-sm hover:bg-line-strong/20"
    >
      <input
          :checked="Number(option.value) === value"
          class="size-4 shrink-0 cursor-pointer accent-primary"
          type="checkbox"
          @change="toggle(option.value)"
      />
      <v-icon v-if="option.icon" size="16">{{ option.icon }}</v-icon>
      <span>{{ option.label }}</span>
    </label>
    <span v-if="value" class="text-xs text-medium-emphasis mt-1">
      {{ facet.labelForValue?.(value) ?? value }}
    </span>
  </div>
</template>
