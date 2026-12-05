<script lang="ts" setup>
import {useId} from 'vue'
import {useFeedbackSubmit} from '../composables/useFeedbackSubmit'
import {useFeedbackText} from '../composables/useFeedbackText'
import type {TargetFeedback} from '../composables/useTargetFeedback'
import type {FeedbackItem} from '../types'
import FeedbackOpenRow from './FeedbackOpenRow.vue'

/**
 * "N waiting": the open reports and suggested edits of this entity, for its owner and the moderators, each with the buttons that
 * decide it. Whoever decides first wins; a late second answer is explained in a sentence and the list shows what is left.
 */
const props = defineProps<{
  feedback: TargetFeedback
  /** The raw entity the items are about. */
  entity: any
  /** Whatever the page loaded for the module's own diff (the stores: their tags). */
  context?: Record<string, unknown>
  /** A moderator acting on somebody else's item (the owner's own item never gets a reason picker). */
  staff: boolean
}>()

const target = props.feedback.target
const {ft} = useFeedbackText(() => target)
const {busy, error, run} = useFeedbackSubmit(() => target)
const headingId = useId()

function decideReport(item: FeedbackItem, decision: 'confirm' | 'dismiss', note?: string, unpublishReason?: string) {
  return run(() => props.feedback.decideReport(item.id, decision, note, unpublishReason, item.reason ?? undefined), ft(`card.done.${decision}`))
}

function decideSuggestion(item: FeedbackItem, decision: 'accept' | 'decline', declineReason?: string) {
  return run(() => props.feedback.decideSuggestion(item.id, decision, declineReason, item.field ?? undefined), ft(`card.done.${decision}`))
}
</script>

<template>
  <v-card :aria-labelledby="headingId" class="p-6" tag="section">
    <div class="flex items-center gap-3">
      <div class="flex size-10 shrink-0 items-center justify-center rounded-lg border border-line bg-background">
        <v-icon aria-hidden="true" color="primary" size="22">mdi:inbox-arrow-down-outline</v-icon>
      </div>
      <div class="min-w-0">
        <h2 :id="headingId" class="m-0 text-lg leading-snug font-heading font-bold">{{ ft('card.title') }}</h2>
        <p class="m-0 text-xs text-medium-emphasis">{{ ft('card.waiting', {count: feedback.waitingCount.value}) }}</p>
      </div>
    </div>

    <ul class="m-0 mt-4 flex list-none flex-col gap-3 p-0">
      <FeedbackOpenRow
          v-for="item in feedback.open.value"
          :key="item.id"
          :busy="busy"
          :context="context"
          :entity="entity"
          :item="item"
          :module="feedback.module"
          :staff="staff"
          @report="(decision, note, reason) => decideReport(item, decision, note, reason)"
          @suggestion="(decision, reason) => decideSuggestion(item, decision, reason)"
      />
    </ul>
    <p v-if="error" class="m-0 mt-3 text-sm text-error" role="alert">{{ error }}</p>
  </v-card>
</template>
