<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {useStoreFieldOptions} from '../composables/useStoreFieldOptions'
import {isEuImplied, withImpliedEu} from '../storeOptions'
import StoreOptionChipGroup from './StoreOptionChipGroup.vue'

/** Where a store ships from. An EU country selects EU too and locks it, so the EU filter finds the store. */
defineProps<{
  label: string
}>()

const shipFrom = defineModel<string[]>({required: true})

const {t} = useI18n()
const {shipFromOptions} = useStoreFieldOptions()

const selection = computed({
  get: () => shipFrom.value,
  set: next => { shipFrom.value = withImpliedEu(next) },
})
const euLocked = computed(() => isEuImplied(shipFrom.value))
</script>

<template>
  <StoreOptionChipGroup
      v-model="selection"
      :hint="euLocked ? t('stores.field.shipFromEuLocked') : undefined"
      :label="label"
      :locked="euLocked ? ['eu'] : []"
      :options="shipFromOptions"
      icon="mdi:warehouse"
      multiple
  />
</template>
