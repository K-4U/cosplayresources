<script lang="ts" setup>
import {computed} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useStoreFieldOptions, type StoreFieldOption} from '../composables/useStoreFieldOptions'
import {parseFeedbackValue} from '../composables/useStoreFeedback'
import {FIELD_SPECS, isSuggestibleField, liveSuggestionValue, type SuggestibleField, type SuggestionValue} from '../storeFeedback'
import StoreDiffChips from './StoreDiffChips.vue'
import StoreDiffPair from './StoreDiffPair.vue'
import StoreDiffWords from './StoreDiffWords.vue'

/**
 * Today's value next to the suggested one, for ONE field, in the form that field reads best in: words marked in a
 * description, added and removed chips in a list, a label next to a label for an option or a short text.
 * Today's value is the store's live one when `store` is given (a suggestion can be outdated), else the one it was made against.
 */
const props = defineProps<{
  /** A suggestion: a `StoreFeedbackItem` of the queue, or the person's own `StoreSuggestion`. The values are JSON strings. */
  item: { field?: string | null; proposedValue?: unknown; baseValue?: unknown }
  /** The live store, to show what it says now. */
  store?: Schema['Store']['type'] | null
  /** The store tags, to show a tag by its name instead of its id. */
  tags?: readonly { id: string; name?: string | null }[]
}>()

const options = useStoreFieldOptions()
const optionsOf: Partial<Record<SuggestibleField, StoreFieldOption[]>> = {
  priceRange: options.priceRangeOptions.value,
  shippingTime: options.shippingTimeOptions.value,
  shipFrom: options.shipFromOptions.value,
  paymentMethods: options.paymentMethodOptions.value,
  languages: options.customerServiceLanguageOptions.value,
}

const field = computed(() => (isSuggestibleField(props.item.field) ? props.item.field : null))
const kind = computed(() => (field.value ? FIELD_SPECS[field.value].kind : null))
const proposed = computed<SuggestionValue>(() => parseFeedbackValue(props.item.proposedValue))
const current = computed<SuggestionValue>(() => {
  if (field.value && props.store) return liveSuggestionValue(field.value, props.store)
  return parseFeedbackValue(props.item.baseValue)
})

const asText = (value: SuggestionValue) => (typeof value === 'string' ? value : '')
const asList = (value: SuggestionValue) => (Array.isArray(value) ? value : [])

/** The words for one stored value: an option's label, a tag's name, else the value itself. */
function labelOf(value: string): string {
  if (field.value === 'tags') return props.tags?.find(tag => tag.id === value)?.name ?? value
  return (field.value && optionsOf[field.value]?.find(option => option.value === value)?.label) ?? value
}
</script>

<template>
  <StoreDiffWords v-if="field === 'description'" :after="asText(proposed)" :before="asText(current)"/>
  <StoreDiffChips v-else-if="kind === 'list'" :after="asList(proposed)" :before="asList(current)" :label-of="labelOf"/>
  <StoreDiffPair v-else-if="kind === 'option'" :after="asText(proposed) && labelOf(asText(proposed))" :before="asText(current) && labelOf(asText(current))"/>
  <StoreDiffPair v-else-if="kind === 'text'" :after="asText(proposed)" :before="asText(current)"/>
</template>
