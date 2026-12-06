<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {formatDate} from '@/utils/dateFormat'
import type {DashboardMetrics} from '../types'

const props = defineProps<{ metrics: DashboardMetrics }>()
const {t} = useI18n()
const moderation = computed(() => props.metrics.moderation)
</script>

<template>
  <section>
    <h2 class="text-[20px] leading-7 font-heading mb-3">{{ t('metrics.moderation.title') }}</h2>
    <v-row>
      <v-col cols="6" md="3">
        <v-card class="h-full" variant="outlined" to="/admin/feedback">
          <v-card-text>
            <div class="text-[12px] text-medium-emphasis">{{ t('metrics.moderation.open') }}</div>
            <div class="text-[28px] leading-9 font-heading">{{ moderation.openReports + moderation.openSuggestions }}</div>
            <div class="text-[12px] text-medium-emphasis">{{ t('metrics.moderation.split', {reports: moderation.openReports, suggestions: moderation.openSuggestions}) }}</div>
          </v-card-text>
        </v-card>
      </v-col>
      <v-col cols="6" md="3">
        <v-card :color="moderation.stale ? 'warning' : undefined" class="h-full" variant="outlined">
          <v-card-text>
            <div class="text-[12px] text-medium-emphasis">{{ t('metrics.moderation.stale') }}</div>
            <div class="text-[28px] leading-9 font-heading">{{ moderation.stale }}</div>
          </v-card-text>
        </v-card>
      </v-col>
      <v-col cols="6" md="3">
        <v-card class="h-full" variant="outlined">
          <v-card-text>
            <div class="text-[12px] text-medium-emphasis">{{ t('metrics.moderation.oldest') }}</div>
            <div class="text-[20px] leading-7 font-heading">{{ formatDate(moderation.oldestOpenAt) }}</div>
          </v-card-text>
        </v-card>
      </v-col>
      <v-col cols="6" md="3">
        <v-card class="h-full" variant="outlined">
          <v-card-text>
            <div class="text-[12px] text-medium-emphasis">{{ t('metrics.moderation.decided') }}</div>
            <div class="text-[28px] leading-9 font-heading">{{ moderation.decidedLast30Days }}</div>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>
    <h3 class="text-[16px] leading-6 font-heading mt-4 mb-2">{{ t('metrics.moderation.latest') }}</h3>
    <v-list v-if="moderation.latestDecisions.length" density="compact">
      <v-list-item
          v-for="decision in moderation.latestDecisions"
          :key="`${decision.kind}-${decision.targetId}-${decision.decidedAt}`"
          :subtitle="`${decision.targetModule} · ${decision.detail}`"
          :title="`${t(`metrics.moderation.kind.${decision.kind}`)}: ${decision.status}`"
      >
        <template #append>
          <span class="text-[12px] text-medium-emphasis">{{ decision.decidedByName ?? '-' }} · {{ formatDate(decision.decidedAt) }}</span>
        </template>
      </v-list-item>
    </v-list>
    <p v-else class="text-medium-emphasis">{{ t('metrics.moderation.none') }}</p>
  </section>
</template>
