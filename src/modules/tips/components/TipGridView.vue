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
  <v-row>
    <v-col v-for="tip in tips" :key="tip.id" cols="12" lg="3" md="4" sm="6">
      <v-card :class="['glass-card h-100 d-flex flex-column tip-card', draft ? 'tip-draft' : '', favouriteIds?.has(tip.id) ? 'tip-favourite' : '']"
              :to="`/tips/${tip.id}`"
              elevation="0" variant="flat">
        <v-card-item class="pa-5 pb-2">
          <div class="d-flex align-start ga-2 mb-1">
            <v-card-title class="text-h6 font-weight-bold text-wrap pa-0 flex-grow-1">
              {{ tip.title || $t('tips.draftUntitled') }}
            </v-card-title>
            <v-chip v-if="draft" color="warning" size="x-small" variant="tonal">{{ $t('tips.draftChip') }}</v-chip>
            <v-icon v-if="favouriteIds?.has(tip.id)" class="flex-shrink-0 mt-1" color="error" size="18">mdi:heart
            </v-icon>
          </div>
          <div class="d-flex flex-wrap align-center ga-1 mt-2">
            <div v-if="tip.skillLevel" class="d-flex ga-0">
              <v-icon v-for="n in 5" :key="n" :color="n <= tip.skillLevel ? 'warning' : 'default'" size="12">
                {{ n <= tip.skillLevel ? 'mdi:star' : 'mdi:star-outline' }}
              </v-icon>
            </div>
            <v-chip v-if="tip.timeRequired" size="x-small" variant="tonal">{{ timeLabel(tip.timeRequired) }}</v-chip>
            <v-chip v-if="tip.budgetImpact" size="x-small" variant="tonal">{{ budgetLabel(tip.budgetImpact) }}</v-chip>
            <v-chip v-if="tip.safetyWarnings?.length" color="warning" prepend-icon="mdi:alert-outline" size="x-small"
                    variant="tonal">
              {{ tip.safetyWarnings.length }} warning{{ tip.safetyWarnings.length > 1 ? 's' : '' }}
            </v-chip>
          </div>
        </v-card-item>
        <v-card-text class="pa-5 pt-0 flex-grow-1">
          <p class="text-medium-emphasis text-body-2 tip-content-clamp">{{ tip.content ?? '' }}</p>
        </v-card-text>
        <v-card-actions class="pa-5 pt-0 mt-auto">
          <v-btn class="text-none font-weight-bold" color="primary" rounded="lg" size="small" variant="tonal">
            {{ t('tips.readMore') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-col>
  </v-row>
</template>

<style scoped>
.tip-content-clamp {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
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

.tip-card {
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}

.tip-card:hover {
  transform: translateY(-4px);
}
</style>
