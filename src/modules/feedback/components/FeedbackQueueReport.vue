<script lang="ts" setup>
import {computed} from 'vue'
import {useFeedbackText} from '../composables/useFeedbackText'
import {getFeedbackTarget} from '../registry'
import type {FeedbackItem, ReportDecision} from '../types'
import FeedbackDecision from './FeedbackDecision.vue'
import FeedbackQueueRow from './FeedbackQueueRow.vue'
import FeedbackSubTargetLine from './FeedbackSubTargetLine.vue'

/** A report in a moderators' queue: the reason, the reporter's note, and what it points at (another target, or a part of this one). */
const props = defineProps<{
  module: string
  item: FeedbackItem
  /** The module's raw entities by id, for the names (an unknown id shows as the id). */
  entities: Map<string, any>
  /** Whatever the queue loaded for the module's own widgets (the stores: their branches, to name the one a report is about). */
  context?: Record<string, unknown>
  kindLabel: string
  kindIcon: string
  busy?: boolean
}>()

const emit = defineEmits<{
  decide: [decision: ReportDecision]
}>()

const target = getFeedbackTarget(props.module)
const {ft} = useFeedbackText(() => target)
const nameOf = (id: string) => props.entities.has(id) ? target.labelOf(props.entities.get(id)) || id : id
/** What an action with a text starts with: the live entity's text, or (a removed target) what staff were shown. */
const prefill = computed(() => props.entities.has(props.item.targetId) ? target.confirm.prefillOf?.(props.entities.get(props.item.targetId)) : props.item.targetText ?? undefined)
</script>

<template>
  <FeedbackQueueRow :created-at="item.createdAt" :kind-icon="kindIcon" :kind-label="kindLabel" :title="nameOf(item.targetId)" :to="target.routeOf(item.targetId)">
    <p class="m-0">
      <v-chip color="warning" size="x-small" variant="tonal">{{ ft(`reasons.${item.reason}`) }}</v-chip>
    </p>
    <FeedbackSubTargetLine :context="context" :module="module" :sub-target-id="item.subTargetId"/>
    <p v-if="item.relatedTargetId" class="m-0 mt-1">
      {{ ft('related.label') }}
      <router-link :to="target.routeOf(item.relatedTargetId)" class="text-primary">{{ nameOf(item.relatedTargetId) }}</router-link>
    </p>
    <p v-if="item.note" class="m-0 mt-1">{{ item.note }}</p>
    <p v-if="item.removed" class="m-0 mt-2">
      <v-chip prepend-icon="mdi:delete-outline" size="x-small" variant="tonal">{{ ft('review.removed.label') }}</v-chip>
    </p>
    <div v-if="item.targetText" class="mt-2 rounded-lg border border-line bg-background/40 p-2">
      <p class="m-0 text-xs font-bold tracking-wider text-medium-emphasis uppercase">{{ ft(item.removed ? 'review.removed.text' : 'review.targetText') }}</p>
      <p class="m-0 mt-1 text-sm break-words whitespace-pre-wrap">{{ item.targetText }}</p>
    </div>

    <template #footer>
      <FeedbackDecision
          :busy="busy"
          :module="module"
          :prefill="prefill"
          :reason="item.reason"
          :removed="item.removed ?? false"
          class="mt-3"
          kind="report"
          staff
          @report="decision => emit('decide', decision)"
      />
    </template>
  </FeedbackQueueRow>
</template>
