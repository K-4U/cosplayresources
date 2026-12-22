<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import HomeCardGrid from '@/components/home/HomeCardGrid.vue'
import HomeSection from '@/components/home/HomeSection.vue'
import {useData} from '@/composables/useData'
import {useLatestItems} from '@/composables/useLatestItems'
import {PUBLISHED_FILTER} from '@/drafts/published'
import TipGridItem from '@/modules/tips/components/TipGridItem.vue'
import type {TipListRecord} from '@/modules/tips/composables/useTipList'

const COUNT = 3

const {t} = useI18n()
const client = useData()
const {items, loading} = useLatestItems<TipListRecord>({
  subject: 'Tip',
  fetchPage: nextToken => client.models.Tip.list({filter: PUBLISHED_FILTER, nextToken}) as any,
  count: COUNT,
})
</script>

<template>
  <HomeSection v-if="loading || items.length" :all-label="t('home.latest.tips.all')" :title="t('home.latest.tips.title')" all-to="/tips">
    <HomeCardGrid v-slot="{item}" :count="COUNT" :items="items" :loading="loading">
      <TipGridItem :tip="item" hide-counts/>
    </HomeCardGrid>
  </HomeSection>
</template>
