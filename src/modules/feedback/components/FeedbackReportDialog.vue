<script lang="ts" setup>
import {computed, ref, watch} from 'vue'
import {useReturnFocus} from '@/composables/useReturnFocus'
import {MAX_NOTE_LENGTH} from '../core'
import {FEEDBACK_OPENER_FALLBACK, useFeedbackSubmit} from '../composables/useFeedbackSubmit'
import {useFeedbackText} from '../composables/useFeedbackText'
import type {TargetFeedback} from '../composables/useTargetFeedback'

/** "Report this": why (one of the module's reasons, the other target for a reason that points at one) and an optional note. */
const props = defineProps<{
  /** The raw entity being reported. */
  entity: any
  feedback: TargetFeedback
}>()

const open = defineModel<boolean>({required: true})

const target = props.feedback.target
const {ft} = useFeedbackText(() => target)
const {busy, error, run, clearError} = useFeedbackSubmit(() => target)
useReturnFocus(open, FEEDBACK_OPENER_FALLBACK)

const reason = ref<string | null>(null)
const note = ref('')
const relatedTo = ref<string | null>(null)

/** Nothing to report about what is already known (the module says which reasons make sense for this entity). */
const reasons = computed(() => target.availableReasons?.(props.entity) ?? target.reasons)
const asksForRelated = computed(() => !!reason.value && reason.value === target.relatedReason && !!target.components.RelatedPicker)
const canSend = computed(() => !!reason.value && (!asksForRelated.value || !!relatedTo.value))

watch(open, isOpen => {
  if (!isOpen) return
  reason.value = null
  note.value = ''
  relatedTo.value = null
  clearError()
})

async function send() {
  if (!reason.value) return
  const related = asksForRelated.value ? relatedTo.value ?? undefined : undefined
  if (await run(() => props.feedback.report(reason.value!, note.value, related), ft('report.thanks'))) open.value = false
}
</script>

<template>
  <v-dialog v-model="open" :aria-label="ft('report.title')" max-width="500">
    <v-card class="p-6">
      <h2 class="m-0 mb-1 text-lg font-bold">{{ ft('report.title') }}</h2>
      <p class="m-0 mb-4 text-sm text-medium-emphasis">{{ target.labelOf(entity) }}</p>

      <v-radio-group v-model="reason" :aria-label="ft('report.title')" class="mb-2" hide-details>
        <v-radio v-for="item in reasons" :key="item" :label="ft(`reasons.${item}`)" :value="item"/>
      </v-radio-group>
      <component :is="target.components.RelatedPicker" v-if="asksForRelated" v-model="relatedTo" :target-id="entity.id"/>
      <v-textarea v-model="note" :label="ft('report.note')" :maxlength="MAX_NOTE_LENGTH" auto-grow hide-details rows="2" variant="outlined"/>
      <p v-if="error" class="m-0 mt-3 text-sm text-error" role="alert">{{ error }}</p>

      <div class="mt-5 flex justify-end gap-2">
        <v-btn @click="open = false">{{ $t('common.cancel') }}</v-btn>
        <v-btn :disabled="!canSend" :loading="busy" color="primary" prepend-icon="mdi:flag-outline" @click="send">{{ ft('report.send') }}</v-btn>
      </div>
    </v-card>
  </v-dialog>
</template>
