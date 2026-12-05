<script lang="ts" setup>
definePage({
  meta: {
    action: 'review',
    subject: 'Feedback',
    adminCard: {
      icon: 'mdi:clipboard-check-outline',
      title: 'Feedback review',
      description: 'Reports, suggested edits and suggested shops waiting for a decision',
    },
  },
})
import {computed, nextTick, onMounted, ref, useTemplateRef, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import CenteredSpinner from '@/components/CenteredSpinner.vue'
import FeedbackHandledReport from '@/modules/feedback/components/FeedbackHandledReport.vue'
import FeedbackQueueFilter from '@/modules/feedback/components/FeedbackQueueFilter.vue'
import FeedbackQueueReport from '@/modules/feedback/components/FeedbackQueueReport.vue'
import FeedbackQueueSuggestion from '@/modules/feedback/components/FeedbackQueueSuggestion.vue'
import {useFeedbackTextOf} from '@/modules/feedback/composables/useFeedbackText'
import {useFeedbackQueue, type QueueEntry} from '@/modules/feedback/composables/useFeedbackQueue'
import {useHandledReports} from '@/modules/feedback/composables/useHandledReports'
import type {FeedbackOutcome} from '@/modules/feedback/feedbackOutcome'
import {useToastStore} from '@/stores/toast'

const {t} = useI18n()
const toast = useToastStore()
const queue = useFeedbackQueue()
const {entries, visible, kinds, modules, loading, failed, pendingCount} = queue
const textOf = useFeedbackTextOf()
const handled = useHandledReports()

/** Waiting for a decision, or the reports that were already decided (with who handled them). */
const tab = ref<'waiting' | 'handled'>('waiting')
// Read every time the tab opens: a decision made in the meantime is part of it.
watch(tab, value => {
  if (value === 'handled') handled.load()
})

/** Reports of a module that is switched off have no target to show them with. */
const handledReports = computed(() => handled.reports.value.filter(report => queue.moduleList.value.some(module => module.id === report.targetModule)))

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('feedback.review.title'), disabled: true},
])

const busyKey = ref<string | null>(null)
const listHeading = useTemplateRef<HTMLElement>('listHeading')
const kindOf = (entry: QueueEntry) => queue.kindList.value.find(kind => kind.id === entry.kind)

/** A decided row is gone: keyboard focus would be lost with it, so it moves to the list heading. */
async function focusList() {
  await nextTick()
  listHeading.value?.focus()
}

/** The report and suggestion decisions answer with an outcome; a refused one says why (and ALREADY_DECIDED has reloaded the list). */
async function runFeedback(entry: QueueEntry, action: () => Promise<FeedbackOutcome>, success: string) {
  busyKey.value = entry.key
  try {
    const outcome = await action()
    if (outcome.ok) toast.success(success)
    else toast.error(textOf(entry.module, `errors.${outcome.error}`, {seconds: outcome.retryAfter ?? 60}))
    if (outcome.ok || outcome.error === 'ALREADY_DECIDED') await focusList()
  } finally {
    busyKey.value = null
  }
}

/** A module's own source (the stores' shop rows) carries its decision out itself and names its own words. */
async function runSource(entry: Extract<QueueEntry, {type: 'source'}>, action: string, args: unknown[]) {
  busyKey.value = entry.key
  try {
    const result = await queue.decideSource(entry.source, entry.id, action, args)
    if (result.ok) {
      toast.success(t(result.successKey))
      await focusList()
    } else toast.error(t(result.errorKey))
  } finally {
    busyKey.value = null
  }
}

onMounted(queue.load)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <header class="mb-6 flex flex-wrap items-center gap-3">
      <h1 class="m-0 text-[28px] leading-9 font-heading">{{ t('feedback.review.title') }}</h1>
      <v-chip v-if="pendingCount" color="warning" size="small" variant="tonal">{{ t('feedback.review.pending', {count: pendingCount}) }}</v-chip>
    </header>

    <v-tabs v-model="tab" class="mb-4" density="comfortable">
      <v-tab value="waiting">{{ t('feedback.review.tabs.waiting') }}</v-tab>
      <v-tab value="handled">{{ t('feedback.review.tabs.handled') }}</v-tab>
    </v-tabs>

    <div v-if="tab === 'waiting'" role="tabpanel">
      <CenteredSpinner v-if="loading && !pendingCount"/>
      <v-empty-state v-else-if="failed" :title="t('feedback.review.loadFailed')" icon="mdi:alert-circle-outline">
        <template #actions>
          <v-btn :loading="loading" prepend-icon="mdi:refresh" @click="queue.load">{{ t('feedback.review.retry') }}</v-btn>
        </template>
      </v-empty-state>
      <v-empty-state v-else-if="!entries.length" :text="t('feedback.review.emptyText')" :title="t('feedback.review.empty')" icon="mdi:clipboard-check-outline"/>

      <template v-else>
        <FeedbackQueueFilter
            v-model:kinds="kinds"
            v-model:modules="modules"
            :count-of="queue.countOf"
            :count-of-module="queue.countOfModule"
            :kind-list="queue.kindList.value"
            :module-list="queue.moduleList.value"
            :total="entries.length"
            class="mb-4"
        />

        <h2 ref="listHeading" class="m-0 mb-3 text-lg font-heading font-bold" tabindex="-1">{{ t('feedback.review.listHeading', {count: visible.length}) }}</h2>
        <v-empty-state v-if="!visible.length" :title="t('feedback.review.emptyFiltered')" icon="mdi:filter-remove-outline">
          <template #actions>
            <v-btn @click="kinds = []; modules = []">{{ t('feedback.review.showAll') }}</v-btn>
          </template>
        </v-empty-state>
        <ul v-else class="m-0 flex list-none flex-col gap-3 p-0">
          <li v-for="entry in visible" :key="entry.key">
            <FeedbackQueueReport
                v-if="entry.type === 'report'"
                :busy="busyKey === entry.key"
                :entities="queue.entitiesOf(entry.module)"
                :item="entry.item"
                :kind-icon="kindOf(entry)?.icon ?? ''"
                :kind-label="kindOf(entry)?.label ?? ''"
                :module="entry.module"
                @decide="(decision, note, unpublishReason) => runFeedback(entry, () => queue.decideReport(entry.module, entry.id, decision, note, unpublishReason), t(`feedback.review.report.${decision}`))"
            />
            <FeedbackQueueSuggestion
                v-else-if="entry.type === 'suggestion'"
                :busy="busyKey === entry.key"
                :context="queue.contextOf(entry)"
                :entities="queue.entitiesOf(entry.module)"
                :item="entry.item"
                :kind-icon="kindOf(entry)?.icon ?? ''"
                :kind-label="kindOf(entry)?.label ?? ''"
                :module="entry.module"
                @decide="(decision, declineReason) => runFeedback(entry, () => queue.decideSuggestion(entry.module, entry.id, decision, declineReason), t(`feedback.review.suggestion.${decision}`))"
            />
            <component
                :is="entry.source.Row"
                v-else-if="entry.type === 'source'"
                :busy="busyKey === entry.key"
                :context="queue.contextOf(entry)"
                :entities="queue.entitiesOf(entry.module)"
                :item="entry.item"
                @decide="(action: string, ...args: unknown[]) => runSource(entry, action, args)"
            />
          </li>
        </ul>
      </template>
    </div>

    <div v-else role="tabpanel">
      <CenteredSpinner v-if="handled.loading.value && !handledReports.length"/>
      <v-empty-state v-else-if="handled.failed.value" :title="t('feedback.handled.loadFailed')" icon="mdi:alert-circle-outline">
        <template #actions>
          <v-btn :loading="handled.loading.value" prepend-icon="mdi:refresh" @click="handled.load">{{ t('feedback.review.retry') }}</v-btn>
        </template>
      </v-empty-state>
      <v-empty-state v-else-if="!handledReports.length" :text="t('feedback.handled.emptyText')" :title="t('feedback.handled.empty')" icon="mdi:history"/>
      <template v-else>
        <h2 class="m-0 mb-3 text-lg font-heading font-bold">{{ t('feedback.handled.heading', {count: handledReports.length}) }}</h2>
        <ul class="m-0 flex list-none flex-col gap-3 p-0">
          <li v-for="report in handledReports" :key="report.id">
            <FeedbackHandledReport :entities="queue.entitiesOf(report.targetModule)" :item="report" :module="report.targetModule"/>
          </li>
        </ul>
      </template>
    </div>
  </v-container>
</template>
