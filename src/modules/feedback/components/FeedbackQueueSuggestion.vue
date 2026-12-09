<script lang="ts" setup>
import {useFeedbackText} from '../composables/useFeedbackText'
import {getFeedbackTarget} from '../registry'
import type {FeedbackItem} from '../types'
import FeedbackDecision from './FeedbackDecision.vue'
import FeedbackQueueRow from './FeedbackQueueRow.vue'

/** A suggested edit of ONE field in a moderators' queue: what it is now, what is proposed, and the suggester's note. */
const props = defineProps<{
  module: string
  item: FeedbackItem
  /** The module's raw entities by id: the name of the entity, and the live value the diff compares with. */
  entities: Map<string, any>
  /** Whatever the page loaded for the module's own diff (the stores: their tags). */
  context?: Record<string, unknown>
  kindLabel: string
  kindIcon: string
  busy?: boolean
}>()

const emit = defineEmits<{
  decide: [decision: 'accept' | 'decline', declineReason: string | undefined]
}>()

const target = getFeedbackTarget(props.module)
const {ft} = useFeedbackText(() => target)
const entity = () => props.entities.get(props.item.targetId)
</script>

<template>
  <FeedbackQueueRow
      :created-at="item.createdAt"
      :kind-icon="kindIcon"
      :kind-label="kindLabel"
      :title="(entity() && target.labelOf(entity())) || item.targetId"
      :to="target.routeOf(item.targetId)"
  >
    <p class="m-0 flex flex-wrap items-center gap-2">
      <span class="font-bold">{{ ft(`fields.${item.field}`) }}</span>
      <v-chip v-if="item.outdated" color="warning" prepend-icon="mdi:history" size="x-small" variant="tonal">{{ ft('status.outdated') }}</v-chip>
    </p>
    <p v-if="item.note" class="m-0 mt-1">{{ item.note }}</p>
    <component :is="target.components.Diff" :context="context" :entity="entity()" :item="item" class="mt-2"/>

    <template #footer>
      <FeedbackDecision
          :busy="busy"
          :module="module"
          class="mt-3"
          kind="suggestion"
          :removed="item.removed ?? false"
          staff
          @suggestion="(decision, declineReason) => emit('decide', decision, declineReason)"
      />
    </template>
  </FeedbackQueueRow>
</template>
