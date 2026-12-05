<script lang="ts" setup>
import {computed, ref, useId} from 'vue'
import {useToastStore} from '@/stores/toast'
import {useFeedbackText} from '../composables/useFeedbackText'
import type {ReportRecord, SuggestionRecord, TargetFeedback} from '../composables/useTargetFeedback'
import FeedbackMyRow from './FeedbackMyRow.vue'

/**
 * What the signed-in person sent about THIS entity, with the answer: waiting, then accepted or declined (with the reason),
 * confirmed or dismissed. A waiting one can be withdrawn, an answered one cleared. There is no page for this: it lives here.
 * Nothing shows while there is nothing to show.
 */
const props = defineProps<{
  feedback: TargetFeedback
  /** The raw entity the items are about. */
  entity: any
  /** Whatever the page loaded for the module's own diff (the stores: their tags). */
  context?: Record<string, unknown>
}>()

const target = props.feedback.target
const {ft} = useFeedbackText(() => target)
const toast = useToastStore()
const headingId = useId()
const clearing = ref<string | null>(null)

type Row = { kind: 'report'; record: ReportRecord } | { kind: 'suggestion'; record: SuggestionRecord }

/** Newest first. */
const rows = computed<Row[]>(() => [
  ...props.feedback.myReports.value.map(record => ({kind: 'report', record}) as Row),
  ...props.feedback.mySuggestions.value.map(record => ({kind: 'suggestion', record}) as Row),
].sort((a, b) => String(b.record.createdAt ?? '').localeCompare(String(a.record.createdAt ?? ''))))

async function clear(row: Row) {
  clearing.value = row.record.id
  try {
    if (!(await props.feedback.dismiss(row.kind, row.record.id))) toast.error(ft('errors.FAILED'))
  } finally {
    clearing.value = null
  }
}
</script>

<template>
  <v-card v-if="rows.length" :aria-labelledby="headingId" class="p-6" tag="section">
    <h2 :id="headingId" class="m-0 text-lg leading-snug font-heading font-bold">{{ ft('mine.title') }}</h2>
    <ul class="m-0 mt-3 flex list-none flex-col gap-2 p-0">
      <FeedbackMyRow
          v-for="row in rows"
          :key="row.record.id"
          :busy="clearing === row.record.id"
          :context="context"
          :entity="entity"
          :kind="row.kind"
          :module="feedback.module"
          :record="row.record"
          @clear="clear(row)"
      />
    </ul>
  </v-card>
</template>
