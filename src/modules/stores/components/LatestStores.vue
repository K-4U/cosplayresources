<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import HomeCardGrid from '@/components/home/HomeCardGrid.vue'
import HomeSection from '@/components/home/HomeSection.vue'
import {useData} from '@/composables/useData'
import {useLatestItems} from '@/composables/useLatestItems'
import {PUBLISHED_FILTER} from '@/drafts/published'
import StoreGridItem from '@/modules/stores/components/StoreGridItem.vue'
import type {StoreListRecord} from '@/modules/stores/composables/useStoreList'
import {isClosedStore} from '@/modules/stores/utils/storeClosed'

const COUNT = 3

const {t} = useI18n()
const client = useData()
const {items, loading} = useLatestItems<StoreListRecord>({
  subject: 'Store',
  fetchPage: nextToken => client.models.Store.list({filter: PUBLISHED_FILTER, nextToken}) as any,
  count: COUNT,
  keep: store => !isClosedStore(store),
})
</script>

<template>
  <HomeSection v-if="loading || items.length" :all-label="t('home.latest.stores.all')" :title="t('home.latest.stores.title')" all-to="/stores">
    <HomeCardGrid v-slot="{item}" :count="COUNT" :items="items" :loading="loading">
      <StoreGridItem :store="item" hide-counts/>
    </HomeCardGrid>
  </HomeSection>
</template>
