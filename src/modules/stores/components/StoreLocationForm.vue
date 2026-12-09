<script lang="ts" setup>
import {ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import StoreAddressFields from '@/modules/stores/components/StoreAddressFields.vue'
import type {NewLocation} from '@/modules/stores/composables/useStoreLocations'
import {emptyAddressDraft, houseNumberOf, type AddressDraft} from '@/modules/stores/utils/addressDraft'
import {normalisePostcode} from '@/modules/stores/utils/postcode'

const props = defineProps<{
  /** True while the address is being saved. */
  busy?: boolean
  /** What the server refused, already worded for the person (address not found, duplicate, ...). */
  error?: string
  submitLabel: string
}>()

const emit = defineEmits<{ submit: [location: NewLocation] }>()

const {t} = useI18n()
const address = ref<AddressDraft>(emptyAddressDraft())
const label = ref('')
const showLabel = ref(false)
const touched = ref(false)

function submit() {
  touched.value = true
  const postcode = normalisePostcode(address.value.postcode)
  const number = houseNumberOf(address.value)
  if (!postcode || number === undefined || props.busy) return
  emit('submit', {postcode, houseNumber: number, addition: address.value.addition, label: label.value})
}

/** Called by the parent once the address was accepted. */
function reset() {
  address.value = emptyAddressDraft()
  label.value = ''
  showLabel.value = false
  touched.value = false
}

// A finished save without a refusal empties the form, ready for the next shop.
watch(() => props.busy, (now, before) => {
  if (before && !now && !props.error) reset()
})

defineExpose({reset})
</script>

<template>
  <form class="flex flex-col gap-3" novalidate @submit.prevent="submit">
    <StoreAddressFields v-model="address" :disabled="busy" :error="error" :show-errors="touched"/>

    <v-text-field
        v-if="showLabel"
        v-model="label"
        :disabled="busy"
        :label="t('stores.locations.label.label')"
        hide-details="auto"
        maxlength="60"
        :placeholder="t('stores.locations.label.placeholder')"
        variant="outlined"
    />

    <div class="flex flex-wrap items-center justify-between gap-2">
      <button
          v-if="!showLabel"
          class="cursor-pointer border-none bg-transparent p-0 text-sm text-medium-emphasis underline underline-offset-2 hover:text-primary"
          type="button"
          @click="showLabel = true"
      >
        {{ t('stores.locations.add.label') }}
      </button>
      <span v-else/>
      <v-btn :loading="busy" color="primary" prepend-icon="mdi:map-marker-plus-outline" type="submit">{{ submitLabel }}</v-btn>
    </div>
  </form>
</template>
