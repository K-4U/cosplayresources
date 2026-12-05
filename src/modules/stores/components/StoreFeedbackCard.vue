<script lang="ts" setup>
import {useId} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import {useFeedbackSubmit} from '../composables/useFeedbackSubmit'
import type {StoreFeedback, StoreFeedbackItem} from '../composables/useStoreFeedback'
import type {DeclineReason, UnpublishReason} from '../storeFeedback'
import StoreFeedbackRow from './StoreFeedbackRow.vue'

/**
 * "N waiting": the open reports and suggested edits of this store, for its owner and the moderators, each with the buttons that
 * decide it. Whoever decides first wins; a late second answer is explained in a sentence and the list shows what is left.
 */
const props = defineProps<{
  feedback: StoreFeedback
  store: Schema['Store']['type']
  tags: readonly Schema['StoreTag']['type'][]
  /** A moderator acting on somebody else's store (the owner's own store never gets a reason picker). */
  staff: boolean
}>()

const {t} = useI18n()
const {busy, error, run} = useFeedbackSubmit()
const headingId = useId()

function decideReport(item: StoreFeedbackItem, decision: 'confirm' | 'dismiss', note?: string, unpublishReason?: UnpublishReason) {
  return run(() => props.feedback.decideReport(item.id, decision, note, unpublishReason, item.reason ?? undefined), t(`stores.feedback.card.done.${decision}`))
}

function decideSuggestion(item: StoreFeedbackItem, decision: 'accept' | 'decline', declineReason?: DeclineReason) {
  return run(() => props.feedback.decideSuggestion(item.id, decision, declineReason, item.field ?? undefined), t(`stores.feedback.card.done.${decision}`))
}
</script>

<template>
  <v-card :aria-labelledby="headingId" class="p-6" tag="section">
    <div class="flex items-center gap-3">
      <div class="flex size-10 shrink-0 items-center justify-center rounded-lg border border-line bg-background">
        <v-icon aria-hidden="true" color="primary" size="22">mdi:inbox-arrow-down-outline</v-icon>
      </div>
      <div class="min-w-0">
        <h2 :id="headingId" class="m-0 text-lg leading-snug font-heading font-bold">{{ t('stores.feedback.card.title') }}</h2>
        <p class="m-0 text-xs text-medium-emphasis">{{ t('stores.feedback.card.waiting', {count: feedback.waitingCount.value}) }}</p>
      </div>
    </div>

    <ul class="m-0 mt-4 flex list-none flex-col gap-3 p-0">
      <StoreFeedbackRow
          v-for="item in feedback.open.value"
          :key="item.id"
          :busy="busy"
          :item="item"
          :staff="staff"
          :store="store"
          :tags="tags"
          @report="(decision, note, reason) => decideReport(item, decision, note, reason)"
          @suggestion="(decision, reason) => decideSuggestion(item, decision, reason)"
      />
    </ul>
    <p v-if="error" class="m-0 mt-3 text-sm text-error" role="alert">{{ error }}</p>
  </v-card>
</template>
