<script lang="ts" setup>
definePage({
  meta: {
    action: 'review',
    subject: 'Store',
    adminCard: {
      icon: 'mdi:clipboard-check-outline',
      title: 'Store review',
      description: 'Shop addresses, reports and suggested edits waiting for a decision',
    },
  },
})
import {computed, nextTick, onMounted, ref, useTemplateRef, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import CenteredSpinner from '@/components/CenteredSpinner.vue'
import FeedbackHandledReport from '@/modules/feedback/components/FeedbackHandledReport.vue'
import FeedbackQueueReport from '@/modules/feedback/components/FeedbackQueueReport.vue'
import FeedbackQueueSuggestion from '@/modules/feedback/components/FeedbackQueueSuggestion.vue'
import {useFeedbackErrorText} from '@/modules/feedback/composables/useFeedbackText'
import {useHandledReports} from '@/modules/feedback/composables/useHandledReports'
import type {FeedbackOutcome} from '@/modules/feedback/feedbackOutcome'
import {getFeedbackTarget} from '@/modules/feedback/registry'
import ReviewKindFilter from '@/modules/stores/components/review/ReviewKindFilter.vue'
import ReviewShopFlagBody from '@/modules/stores/components/review/ReviewShopFlagBody.vue'
import ReviewShopSuggestionBody from '@/modules/stores/components/review/ReviewShopSuggestionBody.vue'
import {useReviewQueue} from '@/modules/stores/composables/useReviewQueue'
import {STORES_MODULE_KEY} from '@/modules/stores/settings'
import {REVIEW_KIND_ICON} from '@/modules/stores/utils/reviewKinds'
import {useToastStore} from '@/stores/toast'

const {t} = useI18n()
const toast = useToastStore()
const queue = useReviewQueue()
const {entries, visible, kinds, locations, stores, tags, loading, failed, pendingCount} = queue
const errorText = useFeedbackErrorText(() => getFeedbackTarget(STORES_MODULE_KEY))
const handled = useHandledReports(STORES_MODULE_KEY)

/** Waiting for a decision, or the reports that were already decided (with who handled them). */
const tab = ref<'waiting' | 'handled'>('waiting')
// Read every time the tab opens: a decision made in the meantime is part of it.
watch(tab, value => {
  if (value === 'handled') handled.load()
})

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('stores.review.title'), disabled: true},
])

const busyId = ref<string | null>(null)
const listHeading = useTemplateRef<HTMLElement>('listHeading')

/** A decided row is gone: keyboard focus would be lost with it, so it moves to the list heading. */
async function focusList() {
  await nextTick()
  listHeading.value?.focus()
}

/** The shop decisions answer with true / false. */
async function runShop(id: string, action: () => Promise<boolean>, success: string) {
  busyId.value = id
  try {
    if (await action()) {
      toast.success(success)
      await focusList()
    } else toast.error(t('stores.locations.errors.FAILED'))
  } finally {
    busyId.value = null
  }
}

/** The store decisions answer with an outcome; a refused one says why (and ALREADY_DECIDED has reloaded the list). */
async function runFeedback(id: string, action: () => Promise<FeedbackOutcome>, success: string) {
  busyId.value = id
  try {
    const outcome = await action()
    if (outcome.ok) toast.success(success)
    else toast.error(errorText(outcome))
    if (outcome.ok || outcome.error === 'ALREADY_DECIDED') await focusList()
  } finally {
    busyId.value = null
  }
}

onMounted(queue.load)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <header class="mb-6 flex flex-wrap items-center gap-3">
      <h1 class="m-0 text-[28px] leading-9 font-heading">{{ t('stores.review.title') }}</h1>
      <v-chip v-if="pendingCount" color="warning" size="small" variant="tonal">{{ t('stores.admin.pending', {count: pendingCount}) }}</v-chip>
    </header>

    <v-tabs v-model="tab" class="mb-4" density="comfortable">
      <v-tab value="waiting">{{ t('stores.review.tabs.waiting') }}</v-tab>
      <v-tab value="handled">{{ t('stores.review.tabs.handled') }}</v-tab>
    </v-tabs>

    <div v-if="tab === 'waiting'" role="tabpanel">
      <CenteredSpinner v-if="loading && !pendingCount"/>
      <v-empty-state v-else-if="failed" :title="t('stores.review.loadFailed')" icon="mdi:alert-circle-outline">
        <template #actions>
          <v-btn :loading="loading" prepend-icon="mdi:refresh" @click="queue.load">{{ t('stores.review.retry') }}</v-btn>
        </template>
      </v-empty-state>
      <v-empty-state v-else-if="!entries.length" :text="t('stores.review.emptyText')" :title="t('stores.review.empty')" icon="mdi:clipboard-check-outline"/>

      <template v-else>
        <ReviewKindFilter v-model:kinds="kinds" :entries="entries" class="mb-4"/>

        <h2 ref="listHeading" class="m-0 mb-3 text-lg font-heading font-bold" tabindex="-1">{{ t('stores.review.listHeading', {count: visible.length}) }}</h2>
        <v-empty-state v-if="!visible.length" :title="t('stores.review.emptyFiltered')" icon="mdi:filter-remove-outline">
          <template #actions>
            <v-btn @click="kinds = []">{{ t('stores.review.showAll') }}</v-btn>
          </template>
        </v-empty-state>
        <ul v-else class="m-0 flex list-none flex-col gap-3 p-0">
          <li v-for="entry in visible" :key="`${entry.kind}-${entry.id}`">
            <ReviewShopSuggestionBody
                v-if="entry.kind === 'shopSuggestion'"
                :item="entry.item"
                :stores="stores"
                @approve="runShop(entry.id, () => queue.decideShop(entry.id, 'approve'), t('stores.admin.approved'))"
                @reject="(reason, note) => runShop(entry.id, () => queue.decideShop(entry.id, 'reject', reason, note), t('stores.admin.rejected'))"
            />
            <ReviewShopFlagBody
                v-else-if="entry.kind === 'shopFlag'"
                :item="entry.item"
                :locations="locations"
                :stores="stores"
                @dismiss="runShop(entry.id, () => queue.resolveFlag(entry.id, 'dismissed'), t('stores.admin.flagDismissed'))"
                @remove="runShop(entry.id, () => queue.resolveFlag(entry.id, 'removed'), t('stores.admin.flagRemoved'))"
            />
            <FeedbackQueueReport
              v-else-if="entry.kind === 'storeReport'"
              :busy="busyId === entry.id"
              :entities="stores"
              :item="entry.item"
              :kind-icon="REVIEW_KIND_ICON.storeReport"
              :kind-label="t('stores.review.kinds.storeReport')"
              :module="STORES_MODULE_KEY"
              @decide="(decision, note, unpublishReason) => runFeedback(entry.id, () => queue.decideReport(entry.id, decision, note, unpublishReason), t(`stores.review.report.${decision}`))"
          />
          <FeedbackQueueSuggestion
              v-else
              :busy="busyId === entry.id"
              :context="{tags}"
              :entities="stores"
              :item="entry.item"
              :kind-icon="REVIEW_KIND_ICON.storeSuggestion"
              :kind-label="t('stores.review.kinds.storeSuggestion')"
              :module="STORES_MODULE_KEY"
              @decide="(decision, declineReason) => runFeedback(entry.id, () => queue.decideSuggestion(entry.id, decision, declineReason), t(`stores.review.suggestion.${decision}`))"
          />
        </li>
        </ul>
      </template>
    </div>

    <div v-else role="tabpanel">
      <CenteredSpinner v-if="handled.loading.value && !handled.reports.value.length"/>
      <v-empty-state v-else-if="handled.failed.value" :title="t('stores.review.handled.loadFailed')" icon="mdi:alert-circle-outline">
        <template #actions>
          <v-btn :loading="handled.loading.value" prepend-icon="mdi:refresh" @click="handled.load">{{ t('stores.review.retry') }}</v-btn>
        </template>
      </v-empty-state>
      <v-empty-state v-else-if="!handled.reports.value.length" :text="t('stores.review.handled.emptyText')" :title="t('stores.review.handled.empty')" icon="mdi:history"/>
      <template v-else>
        <h2 class="m-0 mb-3 text-lg font-heading font-bold">{{ t('stores.review.handled.heading', {count: handled.reports.value.length}) }}</h2>
        <ul class="m-0 flex list-none flex-col gap-3 p-0">
          <li v-for="report in handled.reports.value" :key="report.id">
            <FeedbackHandledReport :entities="stores" :item="report" :module="STORES_MODULE_KEY"/>
          </li>
        </ul>
      </template>
    </div>
  </v-container>
</template>
