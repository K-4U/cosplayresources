<script lang="ts" setup>
import type {Schema} from '@amplify/data/resource'
import {useTipLabels} from '@/modules/tips/composables/useTipLabels'

/** The "time required" fact pill of a tip (list cards and search results). Nothing when the tip has no value. */
defineProps<{
  tip: Pick<Schema['Tip']['type'], 'timeRequired'>
}>()

const {timeLabel} = useTipLabels()
</script>

<template>
  <div v-if="tip.timeRequired" class="flex items-center gap-1">
    <v-icon size="13">mdi:clock-outline</v-icon>
    <span>{{ timeLabel(tip.timeRequired) }}</span>
  </div>
</template>
