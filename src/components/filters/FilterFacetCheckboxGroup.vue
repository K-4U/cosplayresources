<script setup lang="ts">
import {computed, toValue} from 'vue'
import type {CheckboxGroupFacetConfig} from '@/composables/filterFacets'

const props = defineProps<{
  facet: CheckboxGroupFacetConfig
  panelId: string
  collapsed: boolean
}>()

const options = computed(() => toValue(props.facet.options))
const selected = computed(() => toValue(props.facet.selected))
const usesListPresentation = computed(() => props.facet.presentation === 'list')
</script>

<template>
  <div
      v-if="usesListPresentation"
      v-show="!collapsed"
      :id="panelId"
      :aria-label="facet.heading"
      class="flex flex-col gap-1"
      role="group"
  >
    <label
        v-for="option in options"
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

  <div
      v-else
      v-show="!collapsed"
      :id="panelId"
      :aria-label="facet.heading"
      class="flex flex-wrap items-center gap-2"
      role="group"
  >
    <label v-for="option in options" :key="option.value" class="inline-flex cursor-pointer items-center">
      <input
          :checked="selected.has(option.value)"
          class="sr-only peer"
          type="checkbox"
          @change="facet.onToggle(option.value)"
      />
      <span class="v-chip inline-flex items-center gap-[0.3rem] h-auto px-3 py-[0.35rem] rounded-full border border-line-strong bg-background text-on-surface text-[0.75rem] leading-[1.2] font-medium shadow-none peer-checked:bg-primary peer-checked:border-primary peer-checked:text-surface peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary-darken-1">
        <v-icon v-if="option.icon" size="14">{{ option.icon }}</v-icon>
        {{ option.label }}
      </span>
    </label>
  </div>
</template>
