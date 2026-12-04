<script setup lang="ts">
import {computed} from 'vue'
import {formatAbsoluteDate, formatRelativeDate} from '@/utils/dateFormat'

const props = defineProps<{
  date: string | null | undefined
  /** Optional label prefix, e.g. "Added", "Updated". Rendered before the relative time. */
  prefix?: string
  /** Abbreviated units ("3d ago") for tight spots. */
  short?: boolean
}>()

const relative = computed(() => formatRelativeDate(props.date, undefined, props.short ? 'narrow' : 'long'))
const absolute = computed(() => formatAbsoluteDate(props.date))
const text = computed(() => props.prefix ? `${props.prefix} ${relative.value}` : relative.value)
</script>

<template>
  <v-tooltip v-if="date" :text="absolute" location="top">
    <template #activator="{ props: tooltipProps }">
      <time :datetime="date" v-bind="tooltipProps">{{ text }}</time>
    </template>
  </v-tooltip>
</template>
