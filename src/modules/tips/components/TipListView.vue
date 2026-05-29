<script lang="ts" setup>
import type {Schema} from '../../../../amplify/data/resource'
import {useI18n} from 'vue-i18n'

type Tip = Schema['Tip']['type'] & {
  skillLevel?: number | null
  timeRequired?: string | null
  budgetImpact?: string | null
  safetyWarnings?: string[] | null
}

const {t} = useI18n()

defineProps<{
  tips: Tip[]
}>()

function timeLabel(v: string) {
  const map: Record<string, string> = {
    short: t('tips.timeShort'),
    medium: t('tips.timeMedium'),
    long: t('tips.timeLong'),
  }
  return map[v] ?? v
}

function budgetLabel(v: string) {
  const map: Record<string, string> = {
    saves_money: t('tips.budgetSavesMoney'),
    cheap: t('tips.budgetCheap'),
    average: t('tips.budgetAverage'),
    investment: t('tips.budgetInvestment'),
  }
  return map[v] ?? v
}
</script>

<template>
  <div class="d-flex flex-column ga-3">
    <v-card v-for="tip in tips" :key="tip.id" :to="`/tips/${tip.id}`" class="glass-card tip-list-item" elevation="0"
            variant="flat">
      <div class="d-flex align-start pa-5 ga-4">
        <div class="tip-icon-circle flex-shrink-0">
          <v-icon color="primary" size="24">mdi:lightbulb</v-icon>
        </div>
        <div class="flex-grow-1 min-w-0">
          <div class="text-h6 font-weight-bold mb-2">{{ tip.title }}</div>
          <div class="d-flex flex-wrap align-center ga-2 mb-2">
            <div v-if="tip.skillLevel" class="d-flex ga-0">
              <v-icon v-for="n in 5" :key="n" :color="n <= tip.skillLevel ? 'warning' : 'default'" size="14">
                {{ n <= tip.skillLevel ? 'mdi:star' : 'mdi:star-outline' }}
              </v-icon>
            </div>
            <v-chip v-if="tip.timeRequired" prepend-icon="mdi:clock-outline" size="x-small" variant="tonal">
              {{ timeLabel(tip.timeRequired) }}
            </v-chip>
            <v-chip v-if="tip.budgetImpact" prepend-icon="mdi:currency-usd" size="x-small" variant="tonal">
              {{ budgetLabel(tip.budgetImpact) }}
            </v-chip>
            <v-chip v-if="tip.safetyWarnings?.length" color="warning" prepend-icon="mdi:alert-outline" size="x-small"
                    variant="tonal">
              {{ tip.safetyWarnings.length }} warning{{ tip.safetyWarnings.length > 1 ? 's' : '' }}
            </v-chip>
          </div>
          <p class="text-medium-emphasis text-body-2 tip-content-clamp">{{ tip.content ?? '' }}</p>
        </div>
        <v-btn append-icon="mdi:arrow-right" class="text-none font-weight-bold flex-shrink-0" color="primary"
               rounded="lg" size="small" variant="tonal">
          {{ t('tips.readMore') }}
        </v-btn>
      </div>
    </v-card>
  </div>
</template>

<style scoped>
.tip-content-clamp {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.tip-icon-circle {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: rgba(var(--v-theme-primary), 0.12);
  display: flex;
  align-items: center;
  justify-content: center;
}

.tip-list-item {
  transition: transform 0.15s ease;
}

.tip-list-item:hover {
  transform: translateX(4px);
}
</style>
