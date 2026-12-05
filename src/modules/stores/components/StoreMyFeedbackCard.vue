<script lang="ts" setup>
import {computed, ref, useId} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import {useToastStore} from '@/stores/toast'
import type {StoreFeedback, StoreReportRecord, StoreSuggestionRecord} from '../composables/useStoreFeedback'
import StoreMyFeedbackRow from './StoreMyFeedbackRow.vue'

/**
 * What the signed-in person sent about THIS store, with the answer: waiting, then accepted or declined (with the reason),
 * confirmed or dismissed. A waiting one can be withdrawn, an answered one cleared. There is no page for this: it lives here.
 * Nothing shows while there is nothing to show.
 */
const props = defineProps<{
  feedback: StoreFeedback
  store: Schema['Store']['type']
  tags: readonly Schema['StoreTag']['type'][]
}>()

const {t} = useI18n()
const toast = useToastStore()
const headingId = useId()
const clearing = ref<string | null>(null)

type Row = { kind: 'report'; record: StoreReportRecord } | { kind: 'suggestion'; record: StoreSuggestionRecord }

/** Newest first. */
const rows = computed<Row[]>(() => [
  ...props.feedback.myReports.value.map(record => ({kind: 'report', record}) as Row),
  ...props.feedback.mySuggestions.value.map(record => ({kind: 'suggestion', record}) as Row),
].sort((a, b) => String(b.record.createdAt ?? '').localeCompare(String(a.record.createdAt ?? ''))))

async function clear(row: Row) {
  clearing.value = row.record.id
  try {
    if (!(await props.feedback.dismiss(row.kind, row.record.id))) toast.error(t('stores.feedback.errors.FAILED'))
  } finally {
    clearing.value = null
  }
}
</script>

<template>
  <v-card v-if="rows.length" :aria-labelledby="headingId" class="p-6" tag="section">
    <h2 :id="headingId" class="m-0 text-lg leading-snug font-heading font-bold">{{ t('stores.feedback.mine.title') }}</h2>
    <ul class="m-0 mt-3 flex list-none flex-col gap-2 p-0">
      <StoreMyFeedbackRow
          v-for="row in rows"
          :key="row.record.id"
          :busy="clearing === row.record.id"
          :kind="row.kind"
          :record="row.record"
          :store="store"
          :tags="tags"
          @clear="clear(row)"
      />
    </ul>
  </v-card>
</template>
