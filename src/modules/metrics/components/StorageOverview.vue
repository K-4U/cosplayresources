<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import type {StorageMetrics} from '../types'
import {formatBytes} from '../format'
import MetricChart from './MetricChart.vue'

const props = defineProps<{ metrics: StorageMetrics }>()
const {t} = useI18n()
const history = computed(() => props.metrics.history)
const categories = computed(() => props.metrics.categories)
</script>

<template>
  <section>
    <v-row>
      <v-col cols="6" md="3">
        <v-card class="h-full" variant="outlined">
          <v-card-text>
            <div class="text-[12px] text-medium-emphasis">{{ t('metrics.storage.total') }}</div>
            <div class="text-[28px] leading-9 font-heading">{{ formatBytes(metrics.totals.bytes) }}</div>
          </v-card-text>
        </v-card>
      </v-col>
      <v-col cols="6" md="3">
        <v-card class="h-full" variant="outlined">
          <v-card-text>
            <div class="text-[12px] text-medium-emphasis">{{ t('metrics.storage.objects') }}</div>
            <div class="text-[28px] leading-9 font-heading">{{ metrics.totals.objects }}</div>
          </v-card-text>
        </v-card>
      </v-col>
      <v-col cols="6" md="3">
        <v-card class="h-full" variant="outlined">
          <v-card-text>
            <div class="text-[12px] text-medium-emphasis">{{ t('metrics.storage.unlinked.label') }}</div>
            <div class="text-[28px] leading-9 font-heading">{{ formatBytes(metrics.unlinked.bytes) }}</div>
            <div class="text-[12px] text-medium-emphasis">{{ t('metrics.storage.unlinked.files', {count: metrics.unlinked.objects}) }}</div>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>
    <v-row class="mt-2">
      <v-col cols="12" md="8">
        <MetricChart :format="formatBytes" :labels="history.map(h => h.day)" :series="[{label: t('metrics.storage.total'), data: history.map(h => h.bytes)}]" :title="t('metrics.storage.historyChart')" type="line"/>
      </v-col>
      <v-col cols="12" md="4">
        <MetricChart :format="formatBytes" :labels="categories.map(c => t(`metrics.storage.category.${c.category}`))" :series="[{label: t('metrics.storage.total'), data: categories.map(c => c.bytes)}]" :title="t('metrics.storage.category.chart')" type="doughnut"/>
      </v-col>
    </v-row>
  </section>
</template>
