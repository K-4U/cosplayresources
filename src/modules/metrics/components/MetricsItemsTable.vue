<script lang="ts" setup>
import {computed, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import type {ItemMetric} from '../types'
import {itemPath} from '../format'

/** Every tracked tip, store and news item with its reach and engagement; search and sort come from the data table. */
const props = defineProps<{ items: ItemMetric[] }>()
const {t} = useI18n()
const search = ref('')
const type = ref<string | null>(null)

const rows = computed(() => props.items
    .filter(item => !type.value || item.entityType === type.value)
    .map(item => ({
      ...item,
      viewsNow: item.views.current,
      favouritesNow: item.favourites ?? 0,
      newFavourites: item.favouriteAdds.current - item.favouriteRemoves.current,
      commentsNow: item.comments,
    })))

const typeOptions = computed(() => ['Tip', 'Store', 'NewsItem'].map(value => ({value, title: t(`metrics.items.types.${value}`)})))

const headers = computed(() => [
  {title: t('metrics.items.title'), key: 'title'},
  {title: t('metrics.items.type'), key: 'entityType'},
  {title: t('metrics.items.views'), key: 'viewsNow', align: 'end' as const},
  {title: t('metrics.items.favourites'), key: 'favouritesNow', align: 'end' as const},
  {title: t('metrics.items.favouriteChange'), key: 'newFavourites', align: 'end' as const},
  {title: t('metrics.items.comments'), key: 'commentsNow', align: 'end' as const},
])
</script>

<template>
  <div>
    <v-row density="compact">
      <v-col cols="12" md="8">
        <v-text-field v-model="search" :label="t('metrics.items.search')" clearable density="compact" hide-details prepend-inner-icon="mdi:magnify"/>
      </v-col>
      <v-col cols="12" md="4">
        <v-select v-model="type" :items="typeOptions" :label="t('metrics.items.type')" clearable density="compact" hide-details/>
      </v-col>
    </v-row>
    <v-data-table :headers="headers" :items="rows" :items-per-page="10" :search="search" :sort-by="[{key: 'viewsNow', order: 'desc'}]" class="mt-2">
      <template #[`item.entityType`]="{ item }">{{ t(`metrics.items.types.${item.entityType}`) }}</template>
      <template #[`item.title`]="{ item }">
        <component :is="itemPath(item.entityType, item.id) ? 'router-link' : 'span'" :to="itemPath(item.entityType, item.id) ?? undefined">{{ item.title }}</component>
        <v-chip v-if="item.status !== 'published'" class="ml-2" size="x-small">{{ t(`metrics.status.${item.status}`) }}</v-chip>
      </template>
    </v-data-table>
  </div>
</template>
