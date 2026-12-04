<script lang="ts" setup>
import type {Schema} from '@amplify/data/resource'
import {useTipLabels} from '@/modules/tips/composables/useTipLabels'

/** The "budget impact" fact pill of a tip (list cards and search results). Nothing when the tip has no value. */
defineProps<{
  tip: Pick<Schema['Tip']['type'], 'budgetImpact'>
}>()

const {budgetLabel} = useTipLabels()
</script>

<template>
  <div v-if="tip.budgetImpact" class="flex items-center gap-1">
    <v-icon size="13">mdi:currency-eur</v-icon>
    <span>{{ budgetLabel(tip.budgetImpact) }}</span>
  </div>
</template>
