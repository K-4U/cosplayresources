<script lang="ts" setup>
import {computed, nextTick, ref, useTemplateRef, watch} from 'vue'
import {useReturnFocus} from '@/composables/useReturnFocus'
import {MAX_NOTE_LENGTH, sameSuggestionValue, type SuggestionValue} from '../core'
import {FEEDBACK_OPENER_FALLBACK, useFeedbackSubmit} from '../composables/useFeedbackSubmit'
import {useFeedbackText} from '../composables/useFeedbackText'
import type {TargetFeedback} from '../composables/useTargetFeedback'
import FeedbackSuggestFieldPicker from './FeedbackSuggestFieldPicker.vue'

/**
 * "Suggest a change": step 1 picks ONE field, step 2 asks for its new value (starting from what the entity says now) and an
 * optional note. Send stays disabled until the value differs from the live one.
 */
const props = defineProps<{
  /** The raw entity the suggestion is about. */
  entity: any
  feedback: TargetFeedback
  /** Whatever the page loaded for the module's own inputs (the stores: their tags). Handed to them as it is. */
  context?: Record<string, unknown>
  /** Open on this field's input at once (the "website may be down" banner suggests a new address). */
  field?: string | null
}>()

const open = defineModel<boolean>({required: true})

const target = props.feedback.target
const {ft} = useFeedbackText(() => target)
const {busy, error, run, clearError} = useFeedbackSubmit(() => target)
useReturnFocus(open, FEEDBACK_OPENER_FALLBACK)
const heading = useTemplateRef<HTMLElement>('heading')

const picked = ref<string | null>(null)
const value = ref<SuggestionValue>('')
const note = ref('')

const fields = computed(() => target.availableFields?.(props.entity) ?? Object.keys(target.fields))
const startedOnField = computed(() => !!props.field)

/** The value as it would be sent: the module fixes what was typed (an address gets its `https://`), then it is cleaned to the field's shape. */
const proposed = computed(() => {
  if (!picked.value) return undefined
  return target.cleanValue(picked.value, target.prepareValue ? target.prepareValue(picked.value, value.value) : value.value)
})
const changed = computed(() => !!picked.value && proposed.value !== undefined
    && !sameSuggestionValue(proposed.value, target.valueOf(picked.value, props.entity)))
const canSend = computed(() => changed.value && !(picked.value && target.valueProblem?.(picked.value, value.value)))

async function pick(field: string | null) {
  picked.value = field
  clearError()
  if (field) {
    const live = target.valueOf(field, props.entity)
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
  if (await run(() => props.feedback.suggest(field, proposed.value as SuggestionValue, note.value), ft('suggest.thanks'))) open.value = false
}
</script>

<template>
  <v-dialog v-model="open" :aria-label="ft('suggest.title')" max-width="560">
    <v-card class="p-6">
      <h2 ref="heading" class="m-0 mb-1 text-lg font-bold outline-none" tabindex="-1">
        {{ picked ? ft(`fields.${picked}`) : ft('suggest.title') }}
      </h2>
      <p class="m-0 mb-4 text-sm text-medium-emphasis">{{ picked ? target.labelOf(entity) : ft('suggest.pickField') }}</p>

      <div class="-mx-1 max-h-[60vh] overflow-y-auto p-1">
        <FeedbackSuggestFieldPicker v-if="!picked" :fields="fields" :target="target" @pick="pick"/>
        <template v-else>
          <component :is="target.components.FieldInput" v-model="value" :context="context" :entity="entity" :field="picked"/>
          <v-textarea v-model="note" :label="ft('suggest.note')" :maxlength="MAX_NOTE_LENGTH" auto-grow class="mt-4" hide-details rows="2" variant="outlined"/>
        </template>
      </div>
      <p v-if="error" class="m-0 mt-3 text-sm text-error" role="alert">{{ error }}</p>

      <div class="mt-5 flex justify-end gap-2">
        <v-btn v-if="picked && !startedOnField" prepend-icon="mdi:arrow-left" @click="pick(null)">{{ $t('common.back') }}</v-btn>
        <v-btn @click="open = false">{{ $t('common.cancel') }}</v-btn>
        <v-btn v-if="picked" :disabled="!canSend" :loading="busy" color="primary" prepend-icon="mdi:send-outline" @click="send">{{ ft('suggest.send') }}</v-btn>
      </div>
    </v-card>
  </v-dialog>
</template>
