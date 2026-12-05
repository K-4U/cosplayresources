<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import type {StoreFeedbackItem} from '../composables/useStoreFeedback'
import type {DeclineReason, UnpublishReason} from '../storeFeedback'
import StoreFeedbackDecision from './StoreFeedbackDecision.vue'
import StoreSuggestionDiff from './StoreSuggestionDiff.vue'

/** One open report or suggested edit as the owner or a moderator reads it (never who sent it), with the buttons that decide it. */
const props = defineProps<{
  item: StoreFeedbackItem
  store: Schema['Store']['type']
  tags: readonly Schema['StoreTag']['type'][]
  /** A moderator acting on somebody else's store: confirming a duplicate or scam asks why the store goes offline. */
  staff: boolean
  busy?: boolean
}>()

const emit = defineEmits<{
  report: [decision: 'confirm' | 'dismiss', note: string | undefined, unpublishReason: UnpublishReason | undefined]
  suggestion: [decision: 'accept' | 'decline', declineReason: DeclineReason | undefined]
}>()

const {t} = useI18n()

const isReport = computed(() => props.item.kind === 'report')
const title = computed(() => isReport.value
    ? t(`stores.feedback.reasons.${props.item.reason}`)
    : t('stores.feedback.card.suggestsField', {field: t(`stores.feedback.fields.${props.item.field}`)}))
</script>

<template>
  <li class="list-none rounded-lg border border-line bg-background/40 p-3">
    <div class="flex flex-wrap items-center gap-2">
      <p class="m-0 text-sm font-bold">{{ title }}</p>
      <v-chip v-if="item.outdated" prepend-icon="mdi:history" size="x-small" variant="tonal">{{ t('stores.feedback.status.outdated') }}</v-chip>
    </div>
    <p v-if="item.note" class="m-0 mt-1 text-sm break-words whitespace-pre-wrap">{{ item.note }}</p>
    <router-link v-if="item.duplicateOfStoreId" :to="`/stores/${item.duplicateOfStoreId}`" class="mt-1 inline-flex items-center gap-1 text-sm font-medium text-primary underline underline-offset-2">
      {{ t('stores.feedback.card.viewOther') }}
      <v-icon aria-hidden="true" size="15">mdi:arrow-right</v-icon>
    </router-link>
    <StoreSuggestionDiff v-if="!isReport" :item="item" :store="store" :tags="tags" class="mt-2"/>
    <StoreFeedbackDecision
        :busy="busy"
        :kind="isReport ? 'report' : 'suggestion'"
        :reason="item.reason"
        :staff="staff"
        class="mt-3"
        @report="(...args) => emit('report', ...args)"
        @suggestion="(...args) => emit('suggestion', ...args)"
    />
  </li>
</template>
