<script setup lang="ts">
import type {SearchHit} from '@/utils/search'
import StorePriceRangeFact from './StorePriceRangeFact.vue'
import StoreShipFromFact from './StoreShipFromFact.vue'
import StoreShippingTimeFact from './StoreShippingTimeFact.vue'

defineProps<{hit: SearchHit}>()
</script>

<template>
  <StorePriceRangeFact :store="hit"/>
  <StoreShippingTimeFact :store="hit"/>
  <StoreShipFromFact :store="hit"/>
</template>
