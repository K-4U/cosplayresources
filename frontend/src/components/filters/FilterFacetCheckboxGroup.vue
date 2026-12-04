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
const presentation = computed(() => props.facet.presentation ?? 'pills')

const SEGMENT_COLUMNS: Record<number, string> = {1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-3', 4: 'grid-cols-4'}
const segmentColumns = computed(() => SEGMENT_COLUMNS[Math.min(options.value.length, 4)] ?? 'grid-cols-2')

/* Look of the toggle faces (`rows`, `segmented`): driven by the hidden checkbox next to them through `peer`. */
const FACE = 'border border-line-strong bg-card text-xs text-on-surface transition-colors duration-150 hover:bg-line-strong/25 peer-checked:border-primary peer-checked:bg-primary/10 peer-checked:font-semibold peer-checked:text-primary-darken-1 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary'
</script>

<template>
  <div
      v-if="presentation === 'list'"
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
          :checked="selected.has(option.value)"
          class="size-4 shrink-0 cursor-pointer accent-primary"
          type="checkbox"
          @change="facet.onToggle(option.value)"
      />
      <v-icon v-if="option.icon" size="16">{{ option.icon }}</v-icon>
      <span>{{ option.label }}</span>
    </label>
  </div>

  <div
      v-else-if="presentation === 'rows'"
      v-show="!collapsed"
      :id="panelId"
      :aria-label="facet.heading"
      class="flex flex-col gap-1"
      role="group"
  >
    <label v-for="option in options" :key="option.value" class="block cursor-pointer">
      <input
          :checked="selected.has(option.value)"
          class="sr-only peer"
          type="checkbox"
          @change="facet.onToggle(option.value)"
      />
      <span :class="FACE" class="flex items-center gap-2 rounded-lg px-3 py-2 font-medium">
        <v-icon v-if="option.icon" color="primary" size="16">{{ option.icon }}</v-icon>
        <span>{{ option.label }}</span>
      </span>
    </label>
  </div>

  <div
      v-else-if="presentation === 'segmented'"
      v-show="!collapsed"
      :id="panelId"
      :aria-label="facet.heading"
      :class="segmentColumns"
      class="grid gap-1"
      role="group"
  >
    <label v-for="option in options" :key="option.value" class="block cursor-pointer">
      <input
          :checked="selected.has(option.value)"
          class="sr-only peer"
          type="checkbox"
          @change="facet.onToggle(option.value)"
      />
      <span :class="FACE" class="flex min-h-8 items-center justify-center rounded-lg px-1.5 py-1 text-center leading-tight">
        {{ option.label }}
      </span>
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
