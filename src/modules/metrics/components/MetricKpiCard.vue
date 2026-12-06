<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import type {PeriodPair} from '../types'
import {changePercent} from '../format'

/** A number for the last 30 days with its change against the 30 days before. */
const props = defineProps<{
  label: string
  value: PeriodPair
  /** Fewer is better (open reports, unfavourites): flips the colour of the change. */
  lowerIsBetter?: boolean
}>()
const {t} = useI18n()
const change = computed(() => changePercent(props.value.current, props.value.previous))
const color = computed(() => {
  if (!change.value) return 'default'
  const good = props.lowerIsBetter ? change.value < 0 : change.value > 0
  return good ? 'success' : 'error'
})
</script>

<template>
  <v-card class="h-full" variant="outlined">
    <v-card-text>
      <div class="text-[12px] leading-4 text-medium-emphasis">{{ label }}</div>
      <div class="text-[28px] leading-9 font-heading">{{ value.current }}</div>
      <v-chip v-if="change !== null" :color="color" size="x-small" variant="tonal">
        {{ change > 0 ? '+' : '' }}{{ change }}%
      </v-chip>
      <span v-else class="text-[12px] text-medium-emphasis">{{ t('metrics.noComparison') }}</span>
      <div class="text-[12px] text-medium-emphasis">{{ t('metrics.previous', {count: value.previous}) }}</div>
    </v-card-text>
  </v-card>
</template>
