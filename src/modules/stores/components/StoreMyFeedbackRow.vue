<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import type {StoreReportRecord, StoreSuggestionRecord} from '../composables/useStoreFeedback'
import StoreSuggestionDiff from './StoreSuggestionDiff.vue'

/** One report or suggestion the signed-in person sent: what it was, the answer in words (with the reason when it was declined), and a way to clear it. */
const props = defineProps<{
  kind: 'report' | 'suggestion'
  record: StoreReportRecord | StoreSuggestionRecord
  store: Schema['Store']['type']
  tags: readonly Schema['StoreTag']['type'][]
  busy?: boolean
}>()

defineEmits<{ clear: [] }>()

const {t} = useI18n()

const isOpen = computed(() => props.record.status === 'open')
const title = computed(() => {
  const record = props.record as Partial<StoreReportRecord & StoreSuggestionRecord>
  return props.kind === 'report'
      ? t(`stores.feedback.reasons.${record.reason}`)
      : t('stores.feedback.card.suggestsField', {field: t(`stores.feedback.fields.${record.field}`)})
})

/** The answer as a sentence. The status word is always there: the icon and tint only echo it. */
const answer = computed(() => {
  const record = props.record as Partial<StoreReportRecord & StoreSuggestionRecord>
  const status = t(`stores.feedback.status.${record.status}`)
  if (record.status === 'open') return t('stores.feedback.mine.waiting')
  if (record.status === 'declined' && record.declineReason) {
    return t('stores.feedback.mine.declinedBecause', {status, reason: t(`stores.feedback.declineReasons.${record.declineReason}`)})
  }
  if (record.status === 'dismissed' && record.decisionNote) return t('stores.feedback.mine.withNote', {status, note: record.decisionNote})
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
      <p class="m-0 mt-0.5 break-words">{{ answer }}</p>
      <StoreSuggestionDiff v-if="kind === 'suggestion'" :item="record as StoreSuggestionRecord" :store="isOpen ? store : null" :tags="tags" class="mt-2"/>
    </div>
    <v-btn :loading="busy" size="x-small" variant="text" @click="$emit('clear')">
      {{ isOpen ? t('stores.feedback.mine.withdraw') : t('stores.feedback.mine.clear') }}
    </v-btn>
  </li>
</template>
