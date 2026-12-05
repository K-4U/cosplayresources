<script lang="ts" setup>
import {computed, nextTick, ref, useTemplateRef, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import {useReturnFocus} from '@/composables/useReturnFocus'
import {FEEDBACK_OPENER_FALLBACK, useFeedbackSubmit} from '../composables/useFeedbackSubmit'
import type {StoreFeedback} from '../composables/useStoreFeedback'
import {
  cleanSuggestionValue,
  liveSuggestionValue,
  MAX_NOTE_LENGTH,
  sameSuggestionValue,
  SUGGESTIBLE_FIELDS,
  type SuggestibleField,
  type SuggestionValue,
} from '../storeFeedback'
import {normalizeStoreUrl, storeUrlProblem} from '../utils/storeUrl'
import StoreSuggestFieldInput from './StoreSuggestFieldInput.vue'
import StoreSuggestFieldPicker from './StoreSuggestFieldPicker.vue'

/**
 * "Suggest a change": step 1 picks ONE field, step 2 asks for its new value (starting from what the store says now) and an
 * optional note. Send stays disabled until the value differs from the live one.
 */
const props = defineProps<{
  store: Schema['Store']['type']
  feedback: StoreFeedback
  /** Every store tag: a tag suggestion picks from them, and the person's own words for the ids. */
  tags: readonly Schema['StoreTag']['type'][]
  /** Open on this field's input at once (the "website may be down" banner suggests a new address). */
  field?: SuggestibleField | null
}>()

const open = defineModel<boolean>({required: true})

const {t} = useI18n()
const {busy, error, run, clearError} = useFeedbackSubmit()
useReturnFocus(open, FEEDBACK_OPENER_FALLBACK)
const heading = useTemplateRef<HTMLElement>('heading')

const picked = ref<SuggestibleField | null>(null)
const value = ref<SuggestionValue>('')
const note = ref('')

/** A store without a website has no shipping to describe (the editor hides them too). */
const fields = computed(() => SUGGESTIBLE_FIELDS.filter(field => props.store.url || (field !== 'shippingTime' && field !== 'shipFrom')))
const startedOnField = computed(() => !!props.field)

/** The value as it would be sent: an address gets its `https://` like in the editor, texts are trimmed, lists de-duplicated. */
const proposed = computed(() => {
  if (!picked.value) return undefined
  const raw = picked.value === 'url' && typeof value.value === 'string' && value.value.trim() ? normalizeStoreUrl(value.value) : value.value
  return cleanSuggestionValue(picked.value, raw)
})
const changed = computed(() => !!picked.value && proposed.value !== undefined
    && !sameSuggestionValue(proposed.value, liveSuggestionValue(picked.value, props.store)))
const canSend = computed(() => changed.value && !(picked.value === 'url' && storeUrlProblem(String(value.value)) !== null))

async function pick(field: SuggestibleField | null) {
  picked.value = field
  clearError()
  if (field) {
    const live = liveSuggestionValue(field, props.store)
    value.value = Array.isArray(live) ? [...live] : live
  }
  // The card that was clicked is gone: keep the focus inside the dialog, on the new step's heading.
  await nextTick()
  heading.value?.focus()
}

watch(open, isOpen => {
  if (!isOpen) return
  note.value = ''
  void pick(props.field ?? null)
})

async function send() {
  if (!picked.value || proposed.value === undefined) return
  const field = picked.value
  if (await run(() => props.feedback.suggest(field, proposed.value as SuggestionValue, note.value), t('stores.feedback.suggest.thanks'))) open.value = false
}
</script>

<template>
  <v-dialog v-model="open" :aria-label="t('stores.feedback.suggest.title')" max-width="560">
    <v-card class="p-6">
      <h2 ref="heading" class="m-0 mb-1 text-lg font-bold outline-none" tabindex="-1">
        {{ picked ? t(`stores.feedback.fields.${picked}`) : t('stores.feedback.suggest.title') }}
      </h2>
      <p class="m-0 mb-4 text-sm text-medium-emphasis">{{ picked ? store.name : t('stores.feedback.suggest.pickField') }}</p>

      <div class="-mx-1 max-h-[60vh] overflow-y-auto p-1">
        <StoreSuggestFieldPicker v-if="!picked" :fields="fields" @pick="pick"/>
        <template v-else>
          <StoreSuggestFieldInput v-model="value" :field="picked" :tags="tags"/>
          <v-textarea v-model="note" :label="t('stores.feedback.suggest.note')" :maxlength="MAX_NOTE_LENGTH" auto-grow class="mt-4" hide-details rows="2" variant="outlined"/>
        </template>
      </div>
      <p v-if="error" class="m-0 mt-3 text-sm text-error" role="alert">{{ error }}</p>

      <div class="mt-5 flex justify-end gap-2">
        <v-btn v-if="picked && !startedOnField" prepend-icon="mdi:arrow-left" @click="pick(null)">{{ t('common.back') }}</v-btn>
        <v-btn @click="open = false">{{ t('common.cancel') }}</v-btn>
        <v-btn v-if="picked" :disabled="!canSend" :loading="busy" color="primary" prepend-icon="mdi:send-outline" @click="send">{{ t('stores.feedback.suggest.send') }}</v-btn>
      </div>
    </v-card>
  </v-dialog>
</template>
