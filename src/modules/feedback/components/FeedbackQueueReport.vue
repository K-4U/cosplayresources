<script lang="ts" setup>
import {useFeedbackText} from '../composables/useFeedbackText'
import {getFeedbackTarget} from '../registry'
import type {FeedbackItem} from '../types'
import FeedbackDecision from './FeedbackDecision.vue'
import FeedbackQueueRow from './FeedbackQueueRow.vue'

/** A report in a moderators' queue: the reason, the reporter's note, and (for a reason that points at another target) the other one. */
const props = defineProps<{
  module: string
  item: FeedbackItem
  /** The module's raw entities by id, for the names (an unknown id shows as the id). */
  entities: Map<string, any>
  kindLabel: string
  kindIcon: string
  busy?: boolean
}>()

const emit = defineEmits<{
  decide: [decision: 'confirm' | 'dismiss', note: string | undefined, unpublishReason: string | undefined]
}>()

const target = getFeedbackTarget(props.module)
const {ft} = useFeedbackText(() => target)
const nameOf = (id: string) => props.entities.has(id) ? target.labelOf(props.entities.get(id)) || id : id
</script>

<template>
  <FeedbackQueueRow :created-at="item.createdAt" :kind-icon="kindIcon" :kind-label="kindLabel" :title="nameOf(item.targetId)" :to="target.routeOf(item.targetId)">
    <p class="m-0">
      <v-chip color="warning" size="x-small" variant="tonal">{{ ft(`reasons.${item.reason}`) }}</v-chip>
    </p>
    <p v-if="item.relatedTargetId" class="m-0 mt-1">
      {{ ft('related.label') }}
      <router-link :to="target.routeOf(item.relatedTargetId)" class="text-primary">{{ nameOf(item.relatedTargetId) }}</router-link>
    </p>
    <p v-if="item.note" class="m-0 mt-1">{{ item.note }}</p>

    <template #footer>
      <FeedbackDecision
          :busy="busy"
          :module="module"
          :reason="item.reason"
          class="mt-3"
          kind="report"
          staff
          @report="(decision, note, unpublishReason) => emit('decide', decision, note, unpublishReason)"
      />
    </template>
  </FeedbackQueueRow>
</template>
