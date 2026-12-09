<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import {formatBytes} from '../format'
import {useDashboardMetrics, useStorageMetrics} from '../composables/useMetricsQuery'

/** The /admin hub overview: headline numbers as tiles that link to the full pages. A fragment of `v-col`s for the hub's row. */
const {t} = useI18n()
const {can} = useAbility<AppAbility>()
const {metrics} = useDashboardMetrics()
const storage = can('admin', 'Metrics') ? useStorageMetrics().metrics : null

const backlog = computed(() => metrics.value ? metrics.value.moderation.openReports + metrics.value.moderation.openSuggestions : null)
const tiles = computed(() => {
  const m = metrics.value
  const list = [
    {key: 'members', icon: 'mdi:account-group-outline', label: t('metrics.tile.members'), value: m?.community.totalMembers ?? '…', note: m ? t('metrics.tile.signups', {count: m.community.signups.current}) : '', to: '/admin/metrics'},
    {key: 'views', icon: 'mdi:eye-outline', label: t('metrics.tile.views'), value: m?.engagement.views.current ?? '…', note: '', to: '/admin/metrics'},
    {key: 'backlog', icon: 'mdi:clipboard-check-outline', label: t('metrics.tile.backlog'), value: backlog.value ?? '…', note: m ? (m.moderation.stale ? t('metrics.tile.stale', {count: m.moderation.stale}) : t('metrics.tile.empty')) : '', to: '/admin/feedback', warn: !!m?.moderation.stale},
  ]
  if (storage) list.push({key: 'storage', icon: 'mdi:database-outline', label: t('metrics.tile.storage'), value: storage.value ? formatBytes(storage.value.totals.bytes) : '…', note: '', to: '/admin/metrics/storage'})
  return list
})
</script>

<template>
  <v-col v-for="tile in tiles" :key="tile.key" cols="6" md="3">
    <v-card :to="tile.to" class="h-full" variant="outlined">
      <v-card-text>
        <div class="flex items-center gap-2 text-[12px] leading-4 text-medium-emphasis">
          <v-icon :icon="tile.icon" size="small"/>
          {{ tile.label }}
        </div>
        <div :data-testid="`admin-tile-${tile.key}`" class="text-[28px] leading-9 font-heading">{{ tile.value }}</div>
        <div :class="tile.warn ? 'text-warning' : 'text-medium-emphasis'" class="text-[12px] leading-4 min-h-4">{{ tile.note }}</div>
      </v-card-text>
    </v-card>
  </v-col>
</template>
