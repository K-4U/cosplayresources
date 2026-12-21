<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import MarkdownEditor from '@/components/ui/MarkdownEditor.vue'
import TagPicker from '@/components/ui/TagPicker.vue'
import {useStoreFieldOptions, type StoreFieldOption} from '../composables/useStoreFieldOptions'
import type {SuggestionValue} from '@/modules/feedback/core'
import {FIELD_SPECS, type SuggestibleField} from '../storeOptions'
import {storeUrlProblem} from '../utils/storeUrl'
import StoreBranchAddressInput from './StoreBranchAddressInput.vue'
import StoreOptionChipGroup from './StoreOptionChipGroup.vue'
import StoreShipFromChipGroup from './StoreShipFromChipGroup.vue'

/**
 * The input for the new value of ONE field, the same controls the editor uses: chips for the fixed answers, the tag picker
 * (pick only, a suggestion cannot create a tag), a text field for the name and the address, the markdown editor for the description,
 * the address fields for a shop that is missing from the store's page.
 */
const props = defineProps<{
  field: SuggestibleField
  /** The store it is about (the engine hands every field input the raw entity). */
  entity?: unknown
  /** What the page loaded for the inputs: `tags`, every store tag, to pick from. */
  context?: { tags?: readonly { id: string; name?: string | null }[] }
}>()

const value = defineModel<SuggestionValue>({required: true})

const {t} = useI18n()
const options = useStoreFieldOptions()

const text = computed({
  get: () => (typeof value.value === 'string' ? value.value : ''),
  set: next => { value.value = next },
})
const list = computed({
  get: () => (Array.isArray(value.value) ? value.value : []),
  set: next => { value.value = next },
})
const choice = computed({
  get: () => (typeof value.value === 'string' ? value.value : null),
  set: next => { value.value = next },
})

const label = computed(() => t(`stores.feedback.fields.${props.field}`))
const tagOptions = computed(() => (props.context?.tags ?? []).map(tag => ({id: tag.id, name: tag.name ?? tag.id})))

/** The editor's own words for an address that cannot be used; nothing while the field is empty. */
const urlError = computed(() => {
  if (props.field !== 'url' || !text.value.trim()) return undefined
  const problem = storeUrlProblem(text.value)
  return problem === 'domain' ? t('stores.url.invalid.domain') : problem === 'format' ? t('stores.url.invalid.label') : undefined
})

/** Which chip group a fixed-answer field is: its options, icon and whether several may be picked. */
const chipGroups = computed(() => ({
  priceRange: {options: options.priceRangeOptions.value, icon: 'mdi:cash-multiple', multiple: false},
  shippingTime: {options: options.shippingTimeOptions.value, icon: 'mdi:truck-delivery-outline', multiple: false},
  paymentMethods: {options: options.paymentMethodOptions.value, icon: 'mdi:credit-card-outline', multiple: true},
  languages: {options: options.customerServiceLanguageOptions.value, icon: 'mdi:translate', multiple: true},
} as Partial<Record<SuggestibleField, { options: StoreFieldOption[]; icon: string; multiple: boolean }>>))
const chips = computed(() => chipGroups.value[props.field])
</script>

<template>
  <v-text-field
      v-if="field === 'name' || field === 'url'"
      v-model="text"
      :error-messages="urlError"
      :label="label"
      :maxlength="FIELD_SPECS[field].maxLength"
      :placeholder="field === 'url' ? t('stores.url.placeholder') : undefined"
      :prepend-inner-icon="field === 'url' ? 'mdi:web' : undefined"
      hide-details="auto"
      variant="outlined"
  />
  <MarkdownEditor v-else-if="field === 'description'" v-model="text" :aria-label="label"/>
  <StoreBranchAddressInput v-else-if="field === 'locations'" v-model="text"/>
  <TagPicker v-else-if="field === 'tags'" v-model="list" :creatable="false" :label="label" :options="tagOptions"/>
  <StoreShipFromChipGroup v-else-if="field === 'shipFrom'" v-model="list" :label="label"/>
  <StoreOptionChipGroup
      v-else-if="chips?.multiple"
      v-model="list"
      :icon="chips.icon"
      :label="label"
      :options="chips.options"
      multiple
  />
  <StoreOptionChipGroup v-else-if="chips" v-model="choice" :icon="chips.icon" :label="label" :options="chips.options"/>
</template>
