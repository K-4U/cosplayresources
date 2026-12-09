<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import type {DashboardMetrics} from '../types'
import MetricChart from './MetricChart.vue'
import MetricKpiCard from './MetricKpiCard.vue'
import MetricsItemsTable from './MetricsItemsTable.vue'

const props = defineProps<{ metrics: DashboardMetrics }>()
const {t} = useI18n()
const engagement = computed(() => props.metrics.engagement)
const days = computed(() => engagement.value.daily.map(d => d.day))
</script>

<template>
  <section>
    <h2 class="text-[20px] leading-7 font-heading mb-3">{{ t('metrics.engagement.title') }}</h2>
    <v-row>
      <v-col cols="6" md="3"><MetricKpiCard :label="t('metrics.engagement.views.label')" :value="engagement.views"/></v-col>
      <v-col cols="6" md="3"><MetricKpiCard :label="t('metrics.engagement.favourite.adds')" :value="engagement.favouriteAdds"/></v-col>
      <v-col cols="6" md="3"><MetricKpiCard :label="t('metrics.engagement.favourite.removes')" :value="engagement.favouriteRemoves" lower-is-better/></v-col>
      <v-col cols="6" md="3"><MetricKpiCard :label="t('metrics.engagement.comments')" :value="engagement.comments"/></v-col>
    </v-row>
    <v-row class="mt-2">
      <v-col cols="12" md="6">
        <MetricChart :labels="days" :series="[{label: t('metrics.engagement.views.label'), data: engagement.daily.map(d => d.views)}]" :title="t('metrics.engagement.views.chart')" type="line"/>
      </v-col>
      <v-col cols="12" md="6">
        <MetricChart :labels="days" :series="[
          {label: t('metrics.engagement.favourite.adds'), data: engagement.daily.map(d => d.favouriteAdds), tone: 'success'},
          {label: t('metrics.engagement.favourite.removes'), data: engagement.daily.map(d => d.favouriteRemoves), tone: 'error'},
        ]" :title="t('metrics.engagement.favouritesChart')" type="line"/>
      </v-col>
    </v-row>
    <h3 class="text-[16px] leading-6 font-heading mt-6 mb-2">{{ t('metrics.items.heading') }}</h3>
    <MetricsItemsTable :items="metrics.items"/>
  </section>
</template>
