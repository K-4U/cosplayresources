<script lang="ts" setup>
definePage({
  meta: {
    titleKey: 'metrics.storage.title',
    action: 'admin',
    subject: 'Metrics',
    adminCard: {icon: 'mdi:database-outline', title: 'Storage usage', description: 'File storage over time, per member and per tip'},
  },
})
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import CenteredSpinner from '@/components/CenteredSpinner.vue'
import {formatDate} from '@/utils/dateFormat'
import StorageOverview from '../components/StorageOverview.vue'
import StorageOwnersTable from '../components/StorageOwnersTable.vue'
import StorageTipsTable from '../components/StorageTipsTable.vue'
import {useStorageMetrics} from '../composables/useMetricsQuery'

const {t} = useI18n()
const {metrics, loading, failed, load} = useStorageMetrics()

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('metrics.title'), to: '/admin/metrics'},
  {title: t('metrics.storage.title'), disabled: true},
])
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <h1 class="text-[28px] leading-9 font-heading mb-4">{{ t('metrics.storage.title') }}</h1>
    <CenteredSpinner v-if="loading && !metrics"/>
    <v-alert v-else-if="failed" type="error">
      {{ t('metrics.failed') }}
      <template #append><v-btn variant="text" @click="load">{{ t('metrics.retry') }}</v-btn></template>
    </v-alert>
    <template v-else-if="metrics">
      <v-alert v-if="!metrics.generatedAt" class="mb-4" type="info">{{ t('metrics.storage.notYet') }}</v-alert>
      <template v-else>
        <p class="text-[12px] text-medium-emphasis mb-4">{{ t('metrics.storage.counted', {date: formatDate(metrics.generatedAt)}) }}</p>
        <StorageOverview :metrics="metrics" class="mb-8"/>
        <StorageOwnersTable :metrics="metrics" class="mb-8"/>
        <StorageTipsTable :metrics="metrics"/>
      </template>
    </template>
  </v-container>
</template>
