<script lang="ts" setup>
definePage({
  meta: {
    titleKey: 'metrics.title',
    action: 'review',
    subject: 'Metrics',
    adminCard: {icon: 'mdi:chart-line', title: 'Site metrics', description: 'Community growth, content engagement and the moderation backlog'},
  },
})
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {useAbility} from '@casl/vue'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import CenteredSpinner from '@/components/CenteredSpinner.vue'
import type {AppAbility} from '@/plugins/ability'
import {formatDate} from '@/utils/dateFormat'
import MetricsDashboardCommunity from '../components/MetricsDashboardCommunity.vue'
import MetricsDashboardEngagement from '../components/MetricsDashboardEngagement.vue'
import MetricsDashboardModeration from '../components/MetricsDashboardModeration.vue'
import {useDashboardMetrics} from '../composables/useMetricsQuery'

const {t} = useI18n()
const {can} = useAbility<AppAbility>()
const {metrics, loading, failed, load} = useDashboardMetrics()

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('metrics.title'), disabled: true},
])
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <div class="flex items-center justify-between flex-wrap gap-2 mb-4">
      <h1 class="text-[28px] leading-9 font-heading">{{ t('metrics.title') }}</h1>
      <v-btn v-if="can('admin', 'Metrics')" prepend-icon="mdi:database-outline" to="/admin/metrics/storage" variant="tonal">{{ t('metrics.storage.title') }}</v-btn>
    </div>
    <CenteredSpinner v-if="loading && !metrics"/>
    <v-alert v-else-if="failed" type="error">
      {{ t('metrics.failed') }}
      <template #append><v-btn variant="text" @click="load">{{ t('metrics.retry') }}</v-btn></template>
    </v-alert>
    <template v-else-if="metrics">
      <p class="text-[12px] text-medium-emphasis mb-4">{{ t('metrics.window', {date: formatDate(metrics.generatedAt)}) }}</p>
      <MetricsDashboardCommunity :metrics="metrics" class="mb-8"/>
      <MetricsDashboardEngagement :metrics="metrics" class="mb-8"/>
      <MetricsDashboardModeration :metrics="metrics"/>
    </template>
  </v-container>
</template>
