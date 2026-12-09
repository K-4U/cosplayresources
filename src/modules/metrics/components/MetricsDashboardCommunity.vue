<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import type {DashboardMetrics} from '../types'
import MetricChart from './MetricChart.vue'
import MetricKpiCard from './MetricKpiCard.vue'

const props = defineProps<{ metrics: DashboardMetrics }>()
const {t} = useI18n()
const community = computed(() => props.metrics.community)
const groups = computed(() => props.metrics.groups)
const daily = computed(() => props.metrics.engagement.daily)
</script>

<template>
  <section>
    <h2 class="text-[20px] leading-7 font-heading mb-3">{{ t('metrics.community.title') }}</h2>
    <v-row>
      <v-col cols="6" md="3">
        <v-card class="h-full" variant="outlined">
          <v-card-text>
            <div class="text-[12px] leading-4 text-medium-emphasis">{{ t('metrics.community.totalMembers') }}</div>
            <div class="text-[28px] leading-9 font-heading">{{ community.totalMembers }}</div>
          </v-card-text>
        </v-card>
      </v-col>
      <v-col cols="6" md="3"><MetricKpiCard :label="t('metrics.community.signups.label')" :value="community.signups"/></v-col>
      <v-col cols="6" md="3"><MetricKpiCard :label="t('metrics.community.active.label')" :value="community.activeContributors"/></v-col>
      <v-col cols="6" md="3">
        <v-card class="h-full" variant="outlined">
          <v-card-text>
            <div class="text-[12px] leading-4 text-medium-emphasis">{{ t('metrics.community.returning') }}</div>
            <div class="text-[28px] leading-9 font-heading">{{ community.returningMembers }}</div>
          </v-card-text>
        </v-card>
      </v-col>
      <v-col cols="6" md="4"><MetricKpiCard :label="t('metrics.community.tips')" :value="community.publishedTips"/></v-col>
      <v-col cols="6" md="4"><MetricKpiCard :label="t('metrics.community.stores')" :value="community.publishedStores"/></v-col>
      <v-col cols="6" md="4"><MetricKpiCard :label="t('metrics.community.news')" :value="community.publishedNews"/></v-col>
    </v-row>
    <v-row class="mt-2">
      <v-col cols="12" md="6">
        <MetricChart :labels="daily.map(d => d.day)" :series="[{label: t('metrics.community.signups.label'), data: daily.map(d => d.signups)}]" :title="t('metrics.community.signups.chart')" type="line"/>
      </v-col>
      <v-col cols="12" md="6">
        <MetricChart :labels="groups.map(g => g.group)" :series="[
          {label: t('metrics.community.members'), data: groups.map(g => g.members), tone: 'info'},
          {label: t('metrics.community.joins'), data: groups.map(g => g.joins.current), tone: 'success'},
          {label: t('metrics.community.leaves'), data: groups.map(g => g.leaves.current), tone: 'error'},
        ]" :title="t('metrics.community.groupsChart')" type="bar"/>
      </v-col>
    </v-row>
    <p class="text-[12px] text-medium-emphasis mt-2">{{ t('metrics.community.active.note') }}</p>
  </section>
</template>
