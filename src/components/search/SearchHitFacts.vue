<script lang="ts" setup>
import FactPills from '@/components/ui/FactPills.vue'
import StorePriceRangeFact from '@/modules/stores/components/StorePriceRangeFact.vue'
import StoreShipFromFact from '@/modules/stores/components/StoreShipFromFact.vue'
import StoreShippingTimeFact from '@/modules/stores/components/StoreShippingTimeFact.vue'
import SkillLevelDisplay from '@/modules/tips/components/SkillLevelDisplay.vue'
import TipBudgetFact from '@/modules/tips/components/TipBudgetFact.vue'
import TipReadingTimeFact from '@/modules/tips/components/TipReadingTimeFact.vue'
import TipTimeFact from '@/modules/tips/components/TipTimeFact.vue'
import type {SearchHit} from '@/utils/search'

/**
 * The fact pills of a result, the same ones the list cards show (price, shipping and origin for a store; skill level,
 * time, budget and reading time for a tip), three to a row. The Lambda sends raw values, the shared components label them. Profiles and news have none.
 */
defineProps<{
  hit: SearchHit
}>()
</script>

<template>
  <FactPills v-if="hit.type === 'store' || hit.type === 'tip'">
    <template v-if="hit.type === 'store'">
      <StorePriceRangeFact :store="hit"/>
      <StoreShippingTimeFact :store="hit"/>
      <StoreShipFromFact :store="hit"/>
    </template>
    <template v-else>
      <SkillLevelDisplay :level="hit.skillLevel"/>
      <TipTimeFact :tip="hit"/>
      <TipBudgetFact :tip="hit"/>
      <TipReadingTimeFact :tip="hit"/>
    </template>
  </FactPills>
</template>
