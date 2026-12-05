<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import type {StoreRecord} from '../../composables/useReviewQueue'
import type {StoreFeedbackItem} from '../../composables/useStoreFeedback'
import type {StoreTagRecord} from '../../composables/useStoreTagCategories'
import type {DeclineReason} from '../../storeFeedback'
import StoreFeedbackDecision from '../StoreFeedbackDecision.vue'
import StoreSuggestionDiff from '../StoreSuggestionDiff.vue'
import ReviewRow from './ReviewRow.vue'

/** A suggested edit of ONE field: what it is now, what is proposed, and the suggester's note. */
defineProps<{
  item: StoreFeedbackItem
  stores: Map<string, StoreRecord>
  tags: StoreTagRecord[]
  busy?: boolean
}>()

const emit = defineEmits<{
  decide: [decision: 'accept' | 'decline', declineReason: DeclineReason | undefined]
}>()

const {t} = useI18n()
</script>

<template>
  <ReviewRow :created-at="item.createdAt" :store-id="item.storeId" :stores="stores" kind="storeSuggestion">
    <p class="m-0 flex flex-wrap items-center gap-2">
      <span class="font-bold">{{ t(`stores.feedback.fields.${item.field}`) }}</span>
      <v-chip v-if="item.outdated" color="warning" prepend-icon="mdi:history" size="x-small" variant="tonal">{{ t('stores.feedback.status.outdated') }}</v-chip>
    </p>
    <p v-if="item.note" class="m-0 mt-1">{{ item.note }}</p>
    <StoreSuggestionDiff :item="item" :store="stores.get(item.storeId)" :tags="tags" class="mt-2"/>

    <template #footer>
      <StoreFeedbackDecision
          :busy="busy"
          class="mt-3"
          kind="suggestion"
          staff
          @suggestion="(decision, declineReason) => emit('decide', decision, declineReason)"
      />
    </template>
  </ReviewRow>
</template>
