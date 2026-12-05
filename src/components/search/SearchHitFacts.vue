<script lang="ts" setup>
import FactPills from '@/components/ui/FactPills.vue'
import {searchPresentation} from '@/modules'
import type {SearchHit} from '@/utils/search'
import {computed} from 'vue'

/**
 * The module renders its own facts from the raw hit, using the same pills as its list cards.
 */
const props = defineProps<{
  hit: SearchHit
}>()

const facts = computed(() => searchPresentation(props.hit.type)?.facts)
</script>

<template>
  <FactPills v-if="facts">
    <component :is="facts" :hit="hit"/>
  </FactPills>
</template>
