<script setup lang="ts">
import {computed, toValue} from 'vue'
import type {MaxRatingFacetConfig} from '@/composables/filterFacets'

const props = defineProps<{
  facet: MaxRatingFacetConfig
  panelId: string
  collapsed: boolean
}>()

const value = computed(() => toValue(props.facet.value))

function updateValue(nextValue: number | string) {
  const numericValue = Number(nextValue)
  props.facet.onSetValue(numericValue || null)
}
</script>

<template>
  <div v-show="!collapsed" :id="panelId" class="d-flex flex-column ga-1">
    <v-rating
        :model-value="value ?? 0"
        clearable
        color="warning"
        density="comfortable"
        empty-icon="mdi:star-outline"
        full-icon="mdi:star"
        size="26"
        @update:model-value="updateValue"
    />
    <span v-if="value" class="text-body-small text-medium-emphasis mt-1">
      {{ facet.labelForValue?.(value) ?? value }}
    </span>
  </div>
</template>
