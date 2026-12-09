<script lang="ts" setup>
import {computed, onBeforeUnmount, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useAddressLookup, useLocationErrorText, type FoundAddress} from '@/modules/stores/composables/useStoreLocations'
import {houseNumberOf, isCompleteAddress, type AddressDraft} from '@/modules/stores/utils/addressDraft'
import {cityLine, streetLine} from '@/modules/stores/utils/location'
import {normalisePostcode} from '@/modules/stores/utils/postcode'

/**
 * The three fields of a branch address (postcode, house number, addition) and, once they are complete, the address the lookup
 * finds behind them, so a typo is seen before anything is saved or sent. Used by the direct add and by a suggested shop.
 */
const props = defineProps<{
  disabled?: boolean
  /** Show what is wrong with the postcode and the number (after a first try to send). */
  showErrors?: boolean
  /** What the server refused, worded for the person; shown instead of the lookup's own words. */
  error?: string
}>()

const draft = defineModel<AddressDraft>({required: true})

const {t} = useI18n()

const postcodeError = computed(() => props.showErrors && !normalisePostcode(draft.value.postcode) ? t('stores.locations.postcode.invalid') : undefined)
const numberError = computed(() => props.showErrors && houseNumberOf(draft.value) === undefined ? t('stores.locations.numberInvalid') : undefined)

const lookup = useAddressLookup()
const errorText = useLocationErrorText()
const found = ref<FoundAddress | null>(null)
const lookingUp = ref(false)
const lookupError = ref('')
let timer: ReturnType<typeof setTimeout> | undefined
let latest = 0

async function runLookup() {
  const mine = ++latest
  const outcome = await lookup({postcode: normalisePostcode(draft.value.postcode)!, houseNumber: houseNumberOf(draft.value)!, addition: draft.value.addition})
  if (mine !== latest) return
  lookingUp.value = false
  if (outcome.ok) found.value = outcome.address
  else lookupError.value = errorText(outcome)
}

watch(draft, () => {
  clearTimeout(timer)
  latest += 1
  found.value = null
  lookupError.value = ''
  lookingUp.value = isCompleteAddress(draft.value)
  if (lookingUp.value) timer = setTimeout(runLookup, 400)
}, {deep: true})

onBeforeUnmount(() => clearTimeout(timer))

const shownError = computed(() => props.error || lookupError.value)

const field = <K extends keyof AddressDraft>(key: K) => computed({
  get: () => draft.value[key],
  set: value => { draft.value = {...draft.value, [key]: value} },
})
const postcode = field('postcode')
const houseNumber = field('houseNumber')
const addition = field('addition')
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="grid grid-cols-6 gap-3">
      <v-text-field
          v-model="postcode"
          :disabled="disabled"
          :error-messages="postcodeError"
          :label="t('stores.locations.postcode.label')"
          autocomplete="postal-code"
          class="col-span-3 sm:col-span-2"
          hide-details="auto"
          maxlength="7"
          placeholder="1234 AB"
          variant="outlined"
      />
      <v-text-field
          v-model="houseNumber"
          :disabled="disabled"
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
          :disabled="disabled"
          :label="t('stores.locations.addition')"
          class="col-span-6 sm:col-span-2"
          hide-details="auto"
          maxlength="8"
          placeholder="a, 2, bis"
          variant="outlined"
      />
    </div>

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
  </div>
</template>
