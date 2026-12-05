<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import type {StoreRecord} from '../../composables/useReviewQueue'
import type {LocationFlagRecord, LocationRecord} from '../../composables/useStoreLocations'
import {cityLine, streetLine} from '../../utils/location'
import ReviewRow from './ReviewRow.vue'

/** A report on a shop address: dismiss it, or take the shop off the list. */
const props = defineProps<{
  item: LocationFlagRecord
  /** Every shop by id: the flagged one is looked up here. */
  locations: Map<string, LocationRecord>
  stores: Map<string, StoreRecord>
}>()

const emit = defineEmits<{
  dismiss: []
  remove: []
}>()

const {t} = useI18n()
const location = computed(() => props.locations.get(props.item.locationId))
</script>

<template>
  <ReviewRow :created-at="item.createdAt" :store-id="item.storeId" :stores="stores" kind="shopFlag">
    <p v-if="location" class="m-0">{{ streetLine(location) }}, {{ cityLine(location) }}</p>
    <p class="m-0 mt-1">
      <v-chip color="warning" size="x-small" variant="tonal">{{ t(`stores.locations.flagReasons.${item.reason}`) }}</v-chip>
      <span v-if="item.note" class="ml-2">{{ item.note }}</span>
    </p>

    <template #actions>
      <div class="flex gap-2">
        <v-btn size="small" @click="emit('dismiss')">{{ t('stores.admin.dismiss') }}</v-btn>
        <v-btn color="error" prepend-icon="mdi:delete-outline" size="small" @click="emit('remove')">{{ t('stores.admin.removeShop') }}</v-btn>
      </div>
    </template>
  </ReviewRow>
</template>
