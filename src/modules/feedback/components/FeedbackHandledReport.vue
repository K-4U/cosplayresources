<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {useProfileCache} from '@/composables/useProfileCache'
import {formatDate} from '@/utils/dateFormat'
import {useFeedbackText} from '../composables/useFeedbackText'
import {getFeedbackTarget} from '../registry'
import type {ReportRecord} from '../types'
import FeedbackSubTargetLine from './FeedbackSubTargetLine.vue'

/** A report that was already decided: the reason, what came of it, who handled it and the moderator's note. */
const props = defineProps<{
  module: string
  item: ReportRecord
  /** The module's raw entities by id, for the names (an unknown id shows as the id). */
  entities: Map<string, any>
  /** Whatever the queue loaded for the module's own widgets (the stores: their branches). */
  context?: Record<string, unknown>
}>()

const {t} = useI18n()
const target = getFeedbackTarget(props.module)
const {ft} = useFeedbackText(() => target)

const nameOf = (id: string) => props.entities.has(id) ? target.labelOf(props.entities.get(id)) || id : id
const confirmed = computed(() => props.item.status === 'confirmed')

const {profile: handler, missing: handlerGone} = useProfileCache(() => props.item.decidedBy)
const {profile: reporter, missing: reporterGone} = useProfileCache(() => props.item.owner)
const personName = (profile: typeof handler.value, gone: boolean) =>
  profile?.nickname || profile?.username || (gone ? t('feedback.handled.deletedUser') : t('feedback.handled.anonymous'))
const handlerName = computed(() => personName(handler.value, handlerGone.value))
const reporterName = computed(() => personName(reporter.value, reporterGone.value))
</script>

<template>
  <v-card class="p-4" data-testid="handled-report">
    <div class="flex flex-wrap items-center gap-2">
      <v-chip :color="confirmed ? 'success' : undefined" size="x-small" variant="tonal">
        {{ ft(`status.${item.status}`) }}
      </v-chip>
      <v-chip size="x-small" variant="tonal">{{ ft(`reasons.${item.reason}`) }}</v-chip>
      <router-link :to="target.routeOf(item.targetId)" class="text-sm font-bold text-primary">{{ nameOf(item.targetId) }}</router-link>
    </div>

    <FeedbackSubTargetLine :context="context" :module="module" :sub-target-id="item.subTargetId" class="mt-2 text-sm"/>
    <p v-if="item.relatedTargetId" class="m-0 mt-2 text-sm">
      {{ ft('related.label') }}
      <router-link :to="target.routeOf(item.relatedTargetId)" class="text-primary">{{ nameOf(item.relatedTargetId) }}</router-link>
    </p>
    <p class="m-0 mt-2 text-xs text-medium-emphasis">{{ t('feedback.handled.reportedBy', {name: reporterName, date: formatDate(item.createdAt)}) }}</p>
    <p v-if="item.note" class="m-0 mt-1 text-sm">{{ item.note }}</p>

    <div class="mt-3 border-t border-line pt-3 text-sm">
      <p class="m-0 text-xs text-medium-emphasis">{{ t('feedback.handled.handledBy', {name: handlerName, date: formatDate(item.decidedAt)}) }}</p>
      <p v-if="item.decisionNote" class="m-0 mt-1">
        <span class="font-bold">{{ t('feedback.handled.moderatorNote') }}</span> {{ item.decisionNote }}
      </p>
    </div>
  </v-card>
</template>
