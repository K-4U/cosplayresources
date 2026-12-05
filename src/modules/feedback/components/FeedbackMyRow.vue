<script lang="ts" setup>
import {computed} from 'vue'
import {useFeedbackText} from '../composables/useFeedbackText'
import {getFeedbackTarget} from '../registry'
import type {ReportRecord, SuggestionRecord} from '../types'
import FeedbackSubTargetLine from './FeedbackSubTargetLine.vue'

/** One report or suggestion the signed-in person sent: what it was, the answer in words (with the reason when it was declined), and a way to clear it. */
const props = defineProps<{
  module: string
  kind: 'report' | 'suggestion'
  record: ReportRecord | SuggestionRecord
  /** The raw entity it is about. */
  entity: any
  /** Whatever the page loaded for the module's own diff (the stores: their tags). */
  context?: Record<string, unknown>
  busy?: boolean
}>()

defineEmits<{ clear: [] }>()

const target = getFeedbackTarget(props.module)
const {ft} = useFeedbackText(() => target)

const isOpen = computed(() => props.record.status === 'open')
const title = computed(() => {
  const record = props.record as Partial<ReportRecord & SuggestionRecord>
  return props.kind === 'report'
      ? ft(`reasons.${record.reason}`)
      : ft('card.suggestsField', {field: ft(`fields.${record.field}`)})
})

/** The answer as a sentence. The status word is always there: the icon and tint only echo it. */
const answer = computed(() => {
  const record = props.record as Partial<ReportRecord & SuggestionRecord>
  const status = ft(`status.${record.status}`)
  if (record.status === 'open') return ft('mine.waiting')
  if (record.status === 'declined' && record.declineReason) {
    return ft('mine.declinedBecause', {status, reason: ft(`declineReasons.${record.declineReason}`)})
  }
  if ((record.status === 'dismissed' || record.status === 'confirmed') && record.decisionNote) return ft('mine.withNote', {status, note: record.decisionNote})
  return status
})

const LOOKS: Record<string, { icon: string; tone: string }> = {
  open: {icon: 'mdi:clock-outline', tone: 'border-warning/50'},
  accepted: {icon: 'mdi:check-circle-outline', tone: 'border-secondary/40'},
  confirmed: {icon: 'mdi:check-circle-outline', tone: 'border-secondary/40'},
  declined: {icon: 'mdi:close-circle-outline', tone: 'border-error/35'},
  dismissed: {icon: 'mdi:close-circle-outline', tone: 'border-error/35'},
}
const look = computed(() => LOOKS[props.record.status] ?? LOOKS.open!)
</script>

<template>
  <li :class="look.tone" class="flex list-none items-start gap-2 rounded-lg border border-dashed bg-background/40 p-3 text-xs">
    <v-icon :icon="look.icon" aria-hidden="true" class="mt-0.5" size="16"/>
    <div class="min-w-0 grow">
      <p class="m-0 font-semibold">{{ title }}</p>
      <FeedbackSubTargetLine v-if="kind === 'report'" :context="context" :module="module" :sub-target-id="(record as ReportRecord).subTargetId"/>
      <p class="m-0 mt-0.5 break-words">{{ answer }}</p>
      <component :is="target.components.Diff" v-if="kind === 'suggestion'" :context="context" :entity="isOpen ? entity : null" :item="record" class="mt-2"/>
    </div>
    <v-btn :loading="busy" size="x-small" variant="text" @click="$emit('clear')">
      {{ isOpen ? ft('mine.withdraw') : ft('mine.clear') }}
    </v-btn>
  </li>
</template>
