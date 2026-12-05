<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import type {StoreRecord} from '../../composables/useReviewQueue'
import type {StoreFeedbackItem} from '../../composables/useStoreFeedback'
import type {UnpublishReason} from '../../storeFeedback'
import StoreFeedbackDecision from '../StoreFeedbackDecision.vue'
import ReviewRow from './ReviewRow.vue'

/** A report on a store: the reason, the reporter's note, and (for a duplicate) the other store. */
defineProps<{
  item: StoreFeedbackItem
  stores: Map<string, StoreRecord>
  busy?: boolean
}>()

const emit = defineEmits<{
  decide: [decision: 'confirm' | 'dismiss', note: string | undefined, unpublishReason: UnpublishReason | undefined]
}>()

const {t} = useI18n()
</script>

<template>
  <ReviewRow :created-at="item.createdAt" :store-id="item.storeId" :stores="stores" kind="storeReport">
    <p class="m-0">
      <v-chip color="warning" size="x-small" variant="tonal">{{ t(`stores.feedback.reasons.${item.reason}`) }}</v-chip>
    </p>
    <p v-if="item.duplicateOfStoreId" class="m-0 mt-1">
      {{ t('stores.review.duplicateOf') }}
      <router-link :to="`/stores/${item.duplicateOfStoreId}`" class="text-primary">{{ stores.get(item.duplicateOfStoreId)?.name || item.duplicateOfStoreId }}</router-link>
    </p>
    <p v-if="item.note" class="m-0 mt-1">{{ item.note }}</p>

    <template #footer>
      <StoreFeedbackDecision
          :busy="busy"
          :reason="item.reason"
          class="mt-3"
          kind="report"
          staff
          @report="(decision, note, unpublishReason) => emit('decide', decision, note, unpublishReason)"
      />
    </template>
  </ReviewRow>
</template>
