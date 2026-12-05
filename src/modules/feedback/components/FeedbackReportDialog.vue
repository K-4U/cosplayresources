<script lang="ts" setup>
import {computed, ref, watch} from 'vue'
import {useReturnFocus} from '@/composables/useReturnFocus'
import {MAX_NOTE_LENGTH} from '../core'
import {FEEDBACK_OPENER_FALLBACK, useFeedbackSubmit} from '../composables/useFeedbackSubmit'
import {useFeedbackText} from '../composables/useFeedbackText'
import type {TargetFeedback} from '../composables/useTargetFeedback'
import FeedbackSubTargetLine from './FeedbackSubTargetLine.vue'

/**
 * "Report this": why (one of the module's reasons), the other target for a reason that points at one, the part of the target
 * for a reason that is about a part of it (a store's branch; `branch` preselects it when the button sits on that part), and an optional note.
 */
const props = defineProps<{
  /** The raw entity being reported. */
  entity: any
  feedback: TargetFeedback
  /** The part of the entity the report starts on (the id of the branch whose flag was pressed). */
  subTargetId?: string
  /** Whatever the page loaded for the module's own widgets (the stores: their branches, to name the one being reported). */
  context?: Record<string, unknown>
}>()

const open = defineModel<boolean>({required: true})

const target = props.feedback.target
const {ft} = useFeedbackText(() => target)
const {busy, error, run, clearError} = useFeedbackSubmit(() => target)
useReturnFocus(open, FEEDBACK_OPENER_FALLBACK)

const reason = ref<string | null>(null)
const note = ref('')
const relatedTo = ref<string | null>(null)
const subTarget = ref<string | null>(null)

/** Nothing to report about what is already known (the module says which reasons make sense for this entity); on a part of it, only the reasons about a part. */
const reasons = computed(() => {
  const all = target.availableReasons?.(props.entity) ?? target.reasons
  return props.subTargetId ? all.filter(item => target.subTargetReasons?.includes(item)) : all
})
const asksForRelated = computed(() => !!reason.value && reason.value === target.relatedReason && !!target.components.RelatedPicker)
const asksForSubTarget = computed(() => !!reason.value && !!target.subTargetReasons?.includes(reason.value) && !!target.components.SubTargetPicker)
const canSend = computed(() => !!reason.value && (!asksForRelated.value || !!relatedTo.value) && (!asksForSubTarget.value || !!subTarget.value))

watch(open, isOpen => {
  if (!isOpen) return
  reason.value = null
  note.value = ''
  relatedTo.value = null
  subTarget.value = props.subTargetId ?? null
  clearError()
})

async function send() {
  if (!reason.value) return
  const related = asksForRelated.value ? relatedTo.value ?? undefined : undefined
  const part = asksForSubTarget.value ? subTarget.value ?? undefined : undefined
  if (await run(() => props.feedback.report(reason.value!, note.value, related, part), ft('report.thanks'))) open.value = false
}
</script>

<template>
  <v-dialog v-model="open" :aria-label="ft('report.title')" max-width="500">
    <v-card class="p-6">
      <h2 class="m-0 mb-1 text-lg font-bold">{{ ft('report.title') }}</h2>
      <p class="m-0 text-sm text-medium-emphasis" :class="subTargetId ? 'mb-1' : 'mb-4'">{{ target.labelOf(entity) }}</p>
      <FeedbackSubTargetLine v-if="subTargetId" :context="context" :module="feedback.module" :sub-target-id="subTargetId" class="mb-4 text-sm"/>

      <v-radio-group v-model="reason" :aria-label="ft('report.title')" class="mb-2" hide-details>
        <v-radio v-for="item in reasons" :key="item" :label="ft(`reasons.${item}`)" :value="item"/>
      </v-radio-group>
      <component :is="target.components.RelatedPicker" v-if="asksForRelated" v-model="relatedTo" :target-id="entity.id"/>
      <component :is="target.components.SubTargetPicker" v-if="asksForSubTarget" v-model="subTarget" :target-id="entity.id"/>
      <v-textarea v-model="note" :label="ft('report.note')" :maxlength="MAX_NOTE_LENGTH" auto-grow hide-details rows="2" variant="outlined"/>
      <p v-if="error" class="m-0 mt-3 text-sm text-error" role="alert">{{ error }}</p>

      <div class="mt-5 flex justify-end gap-2">
        <v-btn @click="open = false">{{ $t('common.cancel') }}</v-btn>
        <v-btn :disabled="!canSend" :loading="busy" color="primary" prepend-icon="mdi:flag-outline" @click="send">{{ ft('report.send') }}</v-btn>
      </div>
    </v-card>
  </v-dialog>
</template>
