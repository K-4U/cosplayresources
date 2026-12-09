<script lang="ts" setup>
import {computed, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import type {StorageMetrics} from '../types'
import {formatBytes} from '../format'
import MetricChart from './MetricChart.vue'

/** Storage per tip with the heaviest tips charted, plus the largest single files. */
const props = defineProps<{ metrics: StorageMetrics }>()
const {t} = useI18n()
const search = ref('')
const top = computed(() => props.metrics.tips.slice(0, 10))
const label = (tip: StorageMetrics['tips'][number]) => tip.title ?? tip.tipId
const headers = computed(() => [
  {title: t('metrics.items.title'), key: 'title'},
  {title: t('metrics.storage.owner'), key: 'ownerName'},
  {title: t('metrics.storage.status'), key: 'status'},
  {title: t('metrics.storage.objects'), key: 'objects', align: 'end' as const},
  {title: t('metrics.storage.total'), key: 'bytes', align: 'end' as const},
])
const fileHeaders = computed(() => [
  {title: t('metrics.storage.file'), key: 'key'},
  {title: t('metrics.storage.owner'), key: 'ownerName'},
  {title: t('metrics.storage.total'), key: 'bytes', align: 'end' as const},
])
</script>

<template>
  <section>
    <h2 class="text-[20px] leading-7 font-heading mb-3">{{ t('metrics.storage.per.tip') }}</h2>
    <MetricChart :format="formatBytes" :labels="top.map(label)" :series="[{label: t('metrics.storage.total'), data: top.map(o => o.bytes)}]" :title="t('metrics.storage.top.tipsChart')" horizontal type="bar"/>
    <v-text-field v-model="search" :label="t('metrics.items.search')" class="mt-4" clearable density="compact" hide-details prepend-inner-icon="mdi:magnify"/>
    <v-data-table :headers="headers" :items="metrics.tips" :items-per-page="10" :search="search" :sort-by="[{key: 'bytes', order: 'desc'}]" class="mt-2">
      <template #[`item.title`]="{ item }">
        <router-link :to="`/tips/${item.tipId}`">{{ label(item) }}</router-link>
      </template>
      <template #[`item.status`]="{ item }">{{ t(`metrics.storage.tipStatus.${item.status}`) }}</template>
      <template #[`item.bytes`]="{ item }">{{ formatBytes(item.bytes) }}</template>
    </v-data-table>
    <p v-if="metrics.omitted.tips" class="text-[12px] text-medium-emphasis">{{ t('metrics.storage.omitted', {count: metrics.omitted.tips}) }}</p>

    <h2 class="text-[20px] leading-7 font-heading mt-6 mb-3">{{ t('metrics.storage.largest') }}</h2>
    <v-data-table :headers="fileHeaders" :items="metrics.largestFiles" :items-per-page="10" density="compact">
      <template #[`item.bytes`]="{ item }">{{ formatBytes(item.bytes) }}</template>
    </v-data-table>
  </section>
</template>
