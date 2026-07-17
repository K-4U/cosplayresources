<script setup lang="ts">
import {computed} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useStoreFieldOptions} from '@/modules/stores/composables/useStoreFieldOptions'

const {shippingTimeOptions} = useStoreFieldOptions()

const props = defineProps<{
  store: Pick<Schema['Store']['type'], 'shippingTime'>
}>()

const option = computed(() => shippingTimeOptions.value.find(o => o.value === props.store.shippingTime) ?? null)
</script>

<template>
  <div v-if="option" class="d-flex align-center ga-1">
    <v-icon size="13">{{ option.icon }}</v-icon>
    <span>{{ option.label }}</span>
  </div>
</template>
