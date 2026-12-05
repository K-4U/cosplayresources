<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import type {StoreRecord} from '../../composables/storeQueue'
import type {LocationFlagRecord, LocationRecord} from '../../composables/useStoreLocations'
import {cityLine, streetLine} from '../../utils/location'
import ReviewRow from './ReviewRow.vue'

/** A report on a shop address: dismiss it, or take the shop off the list. */
const props = defineProps<{
  item: LocationFlagRecord
  /** The queue row contract (see `FeedbackQueueSource`): every store by id, and what the source loaded (`locations`: every shop by id). */
  entities: Map<string, StoreRecord>
  context?: Record<string, unknown>
  busy?: boolean
}>()

const emit = defineEmits<{
  decide: [action: 'dismiss' | 'remove']
}>()

const {t} = useI18n()
const location = computed(() => (props.context?.locations as Map<string, LocationRecord> | undefined)?.get(props.item.locationId))
</script>

<template>
  <ReviewRow :created-at="item.createdAt" :store-id="item.storeId" :stores="entities" kind="shopFlag">
    <p v-if="location" class="m-0">{{ streetLine(location) }}, {{ cityLine(location) }}</p>
    <p class="m-0 mt-1">
      <v-chip color="warning" size="x-small" variant="tonal">{{ t(`stores.locations.flagReasons.${item.reason}`) }}</v-chip>
      <span v-if="item.note" class="ml-2">{{ item.note }}</span>
    </p>

    <template #actions>
      <div class="flex gap-2">
        <v-btn :disabled="busy" size="small" @click="emit('decide', 'dismiss')">{{ t('stores.admin.dismiss') }}</v-btn>
        <v-btn :disabled="busy" color="error" prepend-icon="mdi:delete-outline" size="small" @click="emit('decide', 'remove')">{{ t('stores.admin.removeShop') }}</v-btn>
      </div>
    </template>
  </ReviewRow>
</template>
