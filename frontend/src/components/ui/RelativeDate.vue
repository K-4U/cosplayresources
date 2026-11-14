<script setup lang="ts">
import {computed} from 'vue'
import {formatAbsoluteDate, formatRelativeDate} from '@/utils/dateFormat'

const props = defineProps<{
  date: string | null | undefined
  /** Optional label prefix, e.g. "Added", "Updated". Rendered before the relative time. */
  prefix?: string
}>()

const relative = computed(() => formatRelativeDate(props.date))
const absolute = computed(() => formatAbsoluteDate(props.date))
const text = computed(() => props.prefix ? `${props.prefix} ${relative.value}` : relative.value)
</script>

<template>
  <v-tooltip v-if="date" :text="absolute" location="top">
    <template #activator="{ props: tooltipProps }">
      <span v-bind="tooltipProps">{{ text }}</span>
    </template>
  </v-tooltip>
</template>
