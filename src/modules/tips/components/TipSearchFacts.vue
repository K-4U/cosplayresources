<script setup lang="ts">
import type {SearchHit} from '@/utils/search'
import SkillLevelDisplay from './SkillLevelDisplay.vue'
import TipBudgetFact from './TipBudgetFact.vue'
import TipReadingTimeFact from './TipReadingTimeFact.vue'
import TipTimeFact from './TipTimeFact.vue'

defineProps<{hit: SearchHit}>()
</script>

<template>
  <SkillLevelDisplay :level="hit.skillLevel"/>
  <TipTimeFact :tip="hit"/>
  <TipBudgetFact :tip="hit"/>
  <TipReadingTimeFact :tip="hit"/>
</template>
