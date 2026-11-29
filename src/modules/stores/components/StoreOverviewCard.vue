<script lang="ts" setup>
import {computed, type ComputedRef} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import OverviewCard from '@/components/ui/OverviewCard.vue'
import {useStoreFieldOptions, type StoreFieldOption} from '@/modules/stores/composables/useStoreFieldOptions'
import type {StoreFormValues} from '@/modules/stores/composables/useStoreForm'

const props = defineProps<{
  values: Omit<StoreFormValues, 'url' | 'description' | 'faviconUrl'>
  tags: Schema['StoreTag']['type'][]
}>()

const {t} = useI18n()
const {priceRangeOptions, shippingTimeOptions, shipFromOptions, paymentMethodOptions, customerServiceLanguageOptions} = useStoreFieldOptions()

const labelsOf = (options: ComputedRef<StoreFieldOption[]>, picked: string | string[] | null) =>
    options.value.filter(option => [picked].flat().includes(option.value)).map(option => option.label).join(', ')

/** Name, materials and payment are required, so those show whether they are filled in. */
const rows = computed(() => [
  {label: t('stores.fieldName'), value: props.values.name.trim(), required: true},
  {label: t('stores.fieldMaterials'), value: props.tags.filter(tag => props.values.tagIds.includes(tag.id)).map(tag => tag.name).join(', '), required: true},
  {label: t('stores.filterPriceRangeHeading'), value: labelsOf(priceRangeOptions, props.values.priceRange)},
  {label: t('stores.filterShippingTimeHeading'), value: labelsOf(shippingTimeOptions, props.values.shippingTime)},
  {label: t('stores.filterShipFromHeading'), value: labelsOf(shipFromOptions, props.values.shipFrom)},
  {label: t('stores.paymentMethodsHeading'), value: labelsOf(paymentMethodOptions, props.values.paymentMethods), required: true},
  {label: t('stores.customerServiceLanguagesHeading'), value: labelsOf(customerServiceLanguageOptions, props.values.customerServiceLanguages)},
])
</script>

<template>
  <OverviewCard :rows="rows"/>
</template>
