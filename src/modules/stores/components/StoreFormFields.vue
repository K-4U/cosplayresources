<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import MarkdownEditor from '@/components/ui/MarkdownEditor.vue'
import TagSelector from '@/components/ui/TagSelector.vue'
import StoreOptionChipGroup from '@/modules/stores/components/StoreOptionChipGroup.vue'
import {useStoreFieldOptions} from '@/modules/stores/composables/useStoreFieldOptions'
import type {StoreFormValues} from '@/modules/stores/composables/useStoreForm'

defineProps<{
  tags: Schema['StoreTag']['type'][]
  /** Validation messages by field; only `name`, `tagIds` and `paymentMethods` can fail. */
  errors: Partial<Record<keyof StoreFormValues, string | undefined>>
  disabled?: boolean
}>()

const emit = defineEmits<{ submit: [] }>()

const {t} = useI18n()
const {
  priceRangeOptions,
  shippingTimeOptions,
  shipFromOptions,
  paymentMethodOptions,
  customerServiceLanguageOptions,
} = useStoreFieldOptions()

const name = defineModel<string>('name', {required: true})
const tagIds = defineModel<string[]>('tagIds', {required: true})
const priceRange = defineModel<string | null>('priceRange', {required: true})
const shippingTime = defineModel<string | null>('shippingTime', {required: true})
const shipFrom = defineModel<string[]>('shipFrom', {required: true})
const paymentMethods = defineModel<string[]>('paymentMethods', {required: true})
const customerServiceLanguages = defineModel<string[]>('customerServiceLanguages', {required: true})
const description = defineModel<string>('description', {required: true})
</script>

<template>
  <div>
    <v-text-field
        v-model="name"
        :error-messages="errors.name"
        :label="t('stores.fieldName')"
        class="mb-4"
        required
        variant="outlined"
        @keydown.enter.prevent="emit('submit')"
    />

    <TagSelector
        v-model="tagIds"
        :error-messages="errors.tagIds"
        :label="t('stores.fieldTags')"
        :tags="tags"
        class="mb-4"
    />

    <v-divider class="mb-4"/>
    <div class="text-xs text-medium-emphasis font-medium mb-3">{{ t('stores.fieldLogistics') }}</div>
    <StoreOptionChipGroup
        v-model="priceRange"
        :label="t('stores.filterPriceRangeHeading')"
        :options="priceRangeOptions"
        class="mb-4"
    />
    <StoreOptionChipGroup
        v-model="shippingTime"
        :label="t('stores.filterShippingTimeHeading')"
        :options="shippingTimeOptions"
        class="mb-4"
    />
    <StoreOptionChipGroup
        v-model="shipFrom"
        :label="t('stores.filterShipFromHeading')"
        :options="shipFromOptions"
        class="mb-4"
        multiple
    />
    <StoreOptionChipGroup
        v-model="paymentMethods"
        :error="errors.paymentMethods"
        :label="`${t('stores.paymentMethodsHeading')} *`"
        :options="paymentMethodOptions"
        class="mb-4"
        multiple
    />
    <StoreOptionChipGroup
        v-model="customerServiceLanguages"
        :label="t('stores.customerServiceLanguagesHeading')"
        :options="customerServiceLanguageOptions"
        class="mb-4"
        multiple
    />
    <v-divider class="mb-4"/>

    <div class="mb-4">
      <div class="text-xs text-medium-emphasis mb-1 ml-1">{{ t('stores.fieldDescription') }}</div>
      <MarkdownEditor
          v-model="description"
          :aria-label="t('stores.fieldDescription')"
          :disabled="disabled"
          :placeholder="t('stores.fieldDescriptionHint')"
      />
    </div>
  </div>
</template>
