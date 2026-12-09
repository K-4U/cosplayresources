<script lang="ts" setup>
import {computed, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import type {StorageMetrics} from '../types'
import {formatBytes} from '../format'
import MetricChart from './MetricChart.vue'

/** Storage per member (profile pictures + tip images) with the biggest users charted. */
const props = defineProps<{ metrics: StorageMetrics }>()
const {t} = useI18n()
const search = ref('')
const top = computed(() => props.metrics.owners.slice(0, 10))
const label = (owner: StorageMetrics['owners'][number]) => owner.name ?? t('metrics.storage.unknownOwner')
const headers = computed(() => [
  {title: t('metrics.storage.owner'), key: 'name'},
  {title: t('metrics.storage.profile'), key: 'profileBytes', align: 'end' as const},
  {title: t('metrics.storage.tipImages'), key: 'tipImageBytes', align: 'end' as const},
  {title: t('metrics.storage.total'), key: 'bytes', align: 'end' as const},
])
</script>

<template>
  <section>
    <h2 class="text-[20px] leading-7 font-heading mb-3">{{ t('metrics.storage.per.owner') }}</h2>
    <MetricChart :format="formatBytes" :labels="top.map(label)" :series="[{label: t('metrics.storage.total'), data: top.map(o => o.bytes)}]" :title="t('metrics.storage.top.ownersChart')" horizontal type="bar"/>
    <v-text-field v-model="search" :label="t('metrics.items.search')" class="mt-4" clearable density="compact" hide-details prepend-inner-icon="mdi:magnify"/>
    <v-data-table :headers="headers" :items="metrics.owners" :items-per-page="10" :search="search" :sort-by="[{key: 'bytes', order: 'desc'}]" class="mt-2">
      <template #[`item.name`]="{ item }">{{ label(item) }}</template>
      <template #[`item.profileBytes`]="{ item }">{{ formatBytes(item.profileBytes) }}</template>
      <template #[`item.tipImageBytes`]="{ item }">{{ formatBytes(item.tipImageBytes) }}</template>
      <template #[`item.bytes`]="{ item }">{{ formatBytes(item.bytes) }}</template>
    </v-data-table>
    <p v-if="metrics.omitted.owners" class="text-[12px] text-medium-emphasis">{{ t('metrics.storage.omitted', {count: metrics.omitted.owners}) }}</p>
  </section>
</template>
