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
  draft?: boolean
  favouriteIds?: Set<string>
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
    <v-card v-for="tip in tips" :key="tip.id" :class="['glass-card tip-list-item', {'tip-draft': draft, 'tip-favourite': favouriteIds?.has(tip.id)}]"
            :to="`/tips/${tip.id}`"
            elevation="0" variant="flat">
      <div class="d-flex align-start pa-5 ga-4">
        <div :class="['tip-icon-circle flex-shrink-0', draft ? 'tip-icon-circle--draft' : '']">
          <v-icon :color="draft ? 'medium-emphasis' : 'primary'" size="24">
            {{ draft ? 'mdi:pencil-outline' : 'mdi:lightbulb' }}
          </v-icon>
        </div>
        <div class="flex-grow-1 min-w-0">
          <div class="d-flex align-center ga-2 mb-1">
            <span class="text-h6 font-weight-bold">{{ tip.title || $t('tips.draftUntitled') }}</span>
            <v-chip v-if="draft" color="warning" size="x-small" variant="tonal">{{ $t('tips.draftChip') }}</v-chip>
            <v-icon v-if="favouriteIds?.has(tip.id)" class="ml-auto flex-shrink-0" color="error" size="16">mdi:heart
            </v-icon>
          </div>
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

.tip-draft {
  opacity: 0.8;
  border: 1.5px dashed rgba(var(--v-theme-warning), 0.5) !important;
}

.tip-draft:hover {
  opacity: 1;
}

.tip-favourite {
  border: 1.5px solid rgba(var(--v-theme-error), 0.35) !important;
}

.tip-icon-circle--draft {
  background: rgba(var(--v-theme-on-surface), 0.08);
}

.tip-list-item {
  transition: transform 0.15s ease;
}

.tip-list-item:hover {
  transform: translateX(4px);
}
</style>
