<script setup lang="ts">
import {computed} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'
import {useStoreFieldOptions} from '@/modules/stores/composables/useStoreFieldOptions'

const {t} = useI18n()
const {shipFromOptions} = useStoreFieldOptions()

const props = defineProps<{
  store: Pick<Schema['Store']['type'], 'shipFrom'>
}>()

const label = computed(() => {
  const values = Array.isArray(props.store.shipFrom)
      ? props.store.shipFrom.filter((v): v is string => v != null)
      : []
  if (values.length === 0) return null

  const labels = values
      .map(value => shipFromOptions.value.find(o => o.value === value)?.label)
      .filter((l): l is string => !!l)

  return labels.length > 0 ? t('stores.factShipFrom', {values: labels.join(', ')}) : null
})
</script>

<template>
  <div v-if="label" class="d-flex align-center ga-1">
    <v-icon size="13">mdi:earth</v-icon>
    <span>{{ label }}</span>
  </div>
</template>
