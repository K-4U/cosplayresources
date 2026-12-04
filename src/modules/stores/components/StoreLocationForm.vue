<script lang="ts" setup>
import {computed, onBeforeUnmount, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useAddressLookup, useLocationErrorText, type FoundAddress, type NewLocation} from '@/modules/stores/composables/useStoreLocations'
import {cityLine, streetLine} from '@/modules/stores/utils/location'
import {normalisePostcode} from '@/modules/stores/utils/postcode'

const props = defineProps<{
  /** True while the address is being looked up. */
  busy?: boolean
  /** What the server refused, already worded for the person (address not found, duplicate, ...). */
  error?: string
  submitLabel: string
}>()

const emit = defineEmits<{ submit: [location: NewLocation] }>()

const {t} = useI18n()
const postcode = ref('')
const houseNumber = ref('')
const addition = ref('')
const label = ref('')
const showLabel = ref(false)
const touched = ref(false)

const postcodeError = computed(() => touched.value && !normalisePostcode(postcode.value) ? t('stores.locations.postcodeInvalid') : undefined)
const numberError = computed(() => {
  if (!touched.value) return undefined
  const value = Number(houseNumber.value)
  return Number.isInteger(value) && value >= 1 && value <= 99999 ? undefined : t('stores.locations.numberInvalid')
})

// The address behind what was typed, shown before anything is saved: a typo is seen here, not after "Add".
const lookup = useAddressLookup()
const errorText = useLocationErrorText()
const found = ref<FoundAddress | null>(null)
const lookingUp = ref(false)
const lookupError = ref('')
let timer: ReturnType<typeof setTimeout> | undefined
let latest = 0

const complete = computed(() => {
  const number = Number(houseNumber.value)
  return !!normalisePostcode(postcode.value) && Number.isInteger(number) && number >= 1 && number <= 99999
})

async function runLookup() {
  const mine = ++latest
  const outcome = await lookup({postcode: normalisePostcode(postcode.value)!, houseNumber: Number(houseNumber.value), addition: addition.value})
  if (mine !== latest) return
  lookingUp.value = false
  if (outcome.ok) found.value = outcome.address
  else lookupError.value = errorText(outcome)
}

watch([postcode, houseNumber, addition], () => {
  clearTimeout(timer)
  latest += 1
  found.value = null
  lookupError.value = ''
  lookingUp.value = complete.value
  if (complete.value) timer = setTimeout(runLookup, 400)
})

onBeforeUnmount(() => clearTimeout(timer))

const shownError = computed(() => props.error || lookupError.value)

function submit() {
  touched.value = true
  const normalised = normalisePostcode(postcode.value)
  const number = Number(houseNumber.value)
  if (!normalised || !Number.isInteger(number) || number < 1 || number > 99999 || props.busy) return
  emit('submit', {postcode: normalised, houseNumber: number, addition: addition.value, label: label.value})
}

/** Called by the parent once the address was accepted. */
function reset() {
  postcode.value = ''
  houseNumber.value = ''
  addition.value = ''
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
    <div class="grid grid-cols-6 gap-3">
      <v-text-field
          v-model="postcode"
          :disabled="busy"
          :error-messages="postcodeError"
          :label="t('stores.locations.postcode')"
          autocomplete="postal-code"
          class="col-span-3 sm:col-span-2"
          hide-details="auto"
          maxlength="7"
          placeholder="1234 AB"
          variant="outlined"
      />
      <v-text-field
          v-model="houseNumber"
          :disabled="busy"
          :error-messages="numberError"
          :label="t('stores.locations.houseNumber')"
          class="col-span-3 sm:col-span-2"
          hide-details="auto"
          inputmode="numeric"
          maxlength="5"
          variant="outlined"
      />
      <v-text-field
          v-model="addition"
          :disabled="busy"
          :label="t('stores.locations.addition')"
          class="col-span-6 sm:col-span-2"
          hide-details="auto"
          maxlength="8"
          placeholder="a, 2, bis"
          variant="outlined"
      />
    </div>

    <v-text-field
        v-if="showLabel"
        v-model="label"
        :disabled="busy"
        :label="t('stores.locations.label')"
        hide-details="auto"
        maxlength="60"
        :placeholder="t('stores.locations.labelPlaceholder')"
        variant="outlined"
    />

    <div aria-live="polite">
      <p v-if="shownError" class="m-0 flex items-start gap-1.5 text-sm text-error" role="alert">
        <v-icon class="mt-0.5" size="16">mdi:alert-circle-outline</v-icon>
        {{ shownError }}
      </p>
      <p v-else-if="found" class="m-0 flex items-start gap-1.5 text-sm font-medium">
        <v-icon class="mt-0.5" color="success" size="16">mdi:check-circle-outline</v-icon>
        <span>{{ streetLine(found) }}, {{ cityLine(found) }}</span>
      </p>
      <p v-else-if="lookingUp" class="m-0 flex items-center gap-1.5 text-sm text-medium-emphasis">
        <v-progress-circular indeterminate size="14" width="2"/>
        {{ t('stores.locations.lookingUp') }}
      </p>
    </div>

    <div class="flex flex-wrap items-center justify-between gap-2">
      <button
          v-if="!showLabel"
          class="cursor-pointer border-none bg-transparent p-0 text-sm text-medium-emphasis underline underline-offset-2 hover:text-primary"
          type="button"
          @click="showLabel = true"
      >
        {{ t('stores.locations.addLabel') }}
      </button>
      <span v-else/>
      <v-btn :loading="busy" color="primary" prepend-icon="mdi:map-marker-plus-outline" type="submit">{{ submitLabel }}</v-btn>
    </div>
  </form>
</template>
