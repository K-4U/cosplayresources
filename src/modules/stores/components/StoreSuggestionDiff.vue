<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import FeedbackSuggestionDiff from '@/modules/feedback/components/FeedbackSuggestionDiff.vue'
import {isOneOf, parseFeedbackValue, readSuggestionValue, type SuggestionValue} from '@/modules/feedback/core'
import {useStoreFieldOptions, type StoreFieldOption} from '../composables/useStoreFieldOptions'
import {FIELD_SPECS, SUGGESTIBLE_FIELDS, type SuggestibleField} from '../storeOptions'

/**
 * A suggestion for ONE store field next to today's value. Today's value is the store's live one when `entity` is given (a
 * suggestion can be outdated), else the one it was made against. The words for an option or a tag are the store's own.
 */
const props = defineProps<{
  /** A suggestion: a `FeedbackItem` of the queue, or the person's own `Suggestion`. The values are JSON strings. */
  item: { field?: string | null; proposedValue?: unknown; baseValue?: unknown }
  /** The live store, to show what it says now. */
  entity?: Record<string, unknown> | null
  /** What the page loaded: `tags`, the store tags, to show a tag by its name instead of its id. */
  context?: { tags?: readonly { id: string; name?: string | null }[] }
}>()

const {t} = useI18n()
const options = useStoreFieldOptions()
const optionsOf: Partial<Record<SuggestibleField, StoreFieldOption[]>> = {
  priceRange: options.priceRangeOptions.value,
  shippingTime: options.shippingTimeOptions.value,
  shipFrom: options.shipFromOptions.value,
  paymentMethods: options.paymentMethodOptions.value,
  languages: options.customerServiceLanguageOptions.value,
}

const field = computed(() => (isOneOf(SUGGESTIBLE_FIELDS, props.item.field) ? props.item.field : null))
const kind = computed(() => (field.value ? FIELD_SPECS[field.value].kind : null))
const proposed = computed<SuggestionValue>(() => parseFeedbackValue(props.item.proposedValue))
const current = computed<SuggestionValue>(() => {
  if (field.value && props.entity) return readSuggestionValue(FIELD_SPECS[field.value], props.entity)
  return parseFeedbackValue(props.item.baseValue)
})

/** The words for one stored value: an option's label, a tag's name, else the value itself. */
function labelOf(value: string): string {
  if (field.value === 'tags') return props.context?.tags?.find(tag => tag.id === value)?.name ?? value
  return (field.value && optionsOf[field.value]?.find(option => option.value === value)?.label) ?? value
}
</script>

<template>
  <!-- A shop to add is not a new value of something the store has: it is one address, already verified when it was suggested. -->
  <p v-if="field === 'locations'" class="m-0 flex flex-wrap items-center gap-x-2 text-sm">
    <span class="text-medium-emphasis">{{ t('stores.feedback.locations.adds') }}</span>
    <span class="font-semibold">{{ proposed }}</span>
  </p>
  <FeedbackSuggestionDiff v-else-if="kind" :current="current" :kind="kind" :label-of="labelOf" :proposed="proposed" :words="field === 'description'"/>
</template>
