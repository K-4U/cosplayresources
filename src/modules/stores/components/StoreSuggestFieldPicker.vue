<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import SelectableOptionCard from '@/components/ui/SelectableOptionCard.vue'
import type {SuggestibleField} from '../storeFeedback'

defineProps<{ fields: readonly SuggestibleField[] }>()
const emit = defineEmits<{ pick: [field: SuggestibleField] }>()

const {t} = useI18n()

/** One icon per field (a table, never built from the name: the icon scan reads whole string literals). */
const ICONS: Record<SuggestibleField, string> = {
  name: 'mdi:format-title',
  description: 'mdi:text-box-outline',
  url: 'mdi:web',
  priceRange: 'mdi:cash-multiple',
  shippingTime: 'mdi:truck-delivery-outline',
  shipFrom: 'mdi:warehouse',
  paymentMethods: 'mdi:credit-card-outline',
  languages: 'mdi:translate',
  tags: 'mdi:tag-multiple-outline',
}
</script>

<template>
  <div :aria-label="t('stores.feedback.suggest.pickField')" class="grid grid-cols-2 gap-3 sm:grid-cols-3" role="group">
    <SelectableOptionCard
        v-for="field in fields"
        :key="field"
        :icon="ICONS[field]"
        :selected="false"
        :title="t(`stores.feedback.fields.${field}`)"
        :icon-size="26"
        role="button"
        @select="emit('pick', field)"
    />
  </div>
</template>
