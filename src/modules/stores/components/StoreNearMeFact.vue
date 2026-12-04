<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import type {LocationRecord} from '@/modules/stores/composables/useStoreLocations'
import {useNearMe} from '@/modules/stores/composables/useNearMe'
import {formatKm, nearestBranch} from '@/modules/stores/utils/geo'

const props = defineProps<{
  /** The approved shops of the store (none for a webshop). */
  locations?: LocationRecord[]
}>()

const {t} = useI18n()
const {position} = useNearMe()

/** "Utrecht · 8 km" while near me is on, else "N shops" (several), or the city (one). */
const label = computed(() => {
  const shops = props.locations ?? []
  if (!shops.length) return null
  if (position.value) {
    const nearest = nearestBranch(position.value, shops.map(shop => ({...shop, lat: shop.lat, lng: shop.lng})))
    if (nearest) {
      const {under1, value} = formatKm(nearest.km)
      return `${nearest.branch.city} · ${under1 ? t('stores.nearMe.under1km') : t('stores.nearMe.km', {km: value})}`
    }
  }
  return shops.length > 1 ? t('stores.locations.count', {count: shops.length}) : shops[0]!.city
})
</script>

<template>
  <div v-if="label" class="flex items-center gap-1">
    <v-icon size="13">mdi:map-marker-outline</v-icon>
    <span>{{ label }}</span>
  </div>
</template>
