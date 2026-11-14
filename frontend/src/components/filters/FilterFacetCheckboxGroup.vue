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
      class="filter-checkbox-list"
      role="group"
  >
    <label v-for="option in options" :key="option.value" class="filter-checkbox-row">
      <input
          :checked="selected.has(option.value)"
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
      class="layout-cluster"
      role="group"
  >
    <label v-for="option in options" :key="option.value" class="filter-option inline-flex cursor-pointer items-center">
      <input
          :checked="selected.has(option.value)"
          class="sr-only"
          type="checkbox"
          @change="facet.onToggle(option.value)"
      />
      <span class="v-chip badge-equal">
        <v-icon v-if="option.icon" size="14">{{ option.icon }}</v-icon>
        {{ option.label }}
      </span>
    </label>
  </div>
</template>
