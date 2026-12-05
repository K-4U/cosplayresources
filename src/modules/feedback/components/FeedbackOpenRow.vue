<script lang="ts" setup>
import {computed} from 'vue'
import {useFeedbackText} from '../composables/useFeedbackText'
import {getFeedbackTarget} from '../registry'
import type {FeedbackItem, ReportDecision} from '../types'
import FeedbackDecision from './FeedbackDecision.vue'
import FeedbackSubTargetLine from './FeedbackSubTargetLine.vue'

/** One open report or suggested edit as the owner or a moderator reads it (never who sent it), with the buttons that decide it. */
const props = defineProps<{
  module: string
  item: FeedbackItem
  /** The raw entity it is about. */
  entity: any
  /** Whatever the page loaded for the module's own diff (the stores: their tags). */
  context?: Record<string, unknown>
  /** A moderator acting on somebody else's item: confirming a duplicate or scam asks why it goes offline. */
  staff: boolean
  busy?: boolean
}>()

const emit = defineEmits<{
  report: [decision: ReportDecision]
  suggestion: [decision: 'accept' | 'decline', declineReason: string | undefined]
}>()

const target = getFeedbackTarget(props.module)
const {ft} = useFeedbackText(() => target)

const isReport = computed(() => props.item.kind === 'report')
const title = computed(() => isReport.value
    ? ft(`reasons.${props.item.reason}`)
    : ft('card.suggestsField', {field: ft(`fields.${props.item.field}`)}))
</script>

<template>
  <li class="list-none rounded-lg border border-line bg-background/40 p-3">
    <div class="flex flex-wrap items-center gap-2">
      <p class="m-0 text-sm font-bold">{{ title }}</p>
      <v-chip v-if="item.outdated" prepend-icon="mdi:history" size="x-small" variant="tonal">{{ ft('status.outdated') }}</v-chip>
    </div>
    <FeedbackSubTargetLine :context="context" :module="module" :sub-target-id="item.subTargetId" class="mt-1 text-sm"/>
    <p v-if="item.note" class="m-0 mt-1 text-sm break-words whitespace-pre-wrap">{{ item.note }}</p>
    <router-link v-if="item.relatedTargetId" :to="target.routeOf(item.relatedTargetId)" class="mt-1 inline-flex items-center gap-1 text-sm font-medium text-primary underline underline-offset-2">
      {{ ft('related.view') }}
      <v-icon aria-hidden="true" size="15">mdi:arrow-right</v-icon>
    </router-link>
    <component :is="target.components.Diff" v-if="!isReport" :context="context" :entity="entity" :item="item" class="mt-2"/>
    <FeedbackDecision
        :busy="busy"
        :kind="isReport ? 'report' : 'suggestion'"
        :module="module"
        :prefill="target.confirm.prefillOf?.(entity) ?? item.targetText ?? undefined"
        :reason="item.reason"
        :removed="item.removed ?? false"
        :staff="staff"
        class="mt-3"
        @report="decision => emit('report', decision)"
        @suggestion="(...args) => emit('suggestion', ...args)"
    />
  </li>
</template>
