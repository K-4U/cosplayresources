<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import FeedbackQueueRow from '@/modules/feedback/components/FeedbackQueueRow.vue'
import type {ReviewKind, StoreRecord} from '../../composables/useReviewQueue'
import {REVIEW_KIND_ICON} from '../../utils/reviewKinds'

/**
 * The shell of ONE shop row in the moderators' queue: what it is, which store, when. It is the engine's queue row
 * with the store review page's kind words and the store's name and link.
 */
const props = defineProps<{
  kind: ReviewKind
  storeId: string
  createdAt?: string | null
  stores: Map<string, StoreRecord>
}>()

const {t} = useI18n()
const storeName = computed(() => props.stores.get(props.storeId)?.name || props.storeId)
</script>

<template>
  <FeedbackQueueRow
      :created-at="createdAt"
      :kind-icon="REVIEW_KIND_ICON[kind]"
      :kind-label="t(`stores.review.kinds.${kind}`)"
      :title="storeName"
      :to="`/stores/${storeId}`"
  >
    <slot/>
    <template v-if="$slots['title-extra']" #title-extra>
      <slot name="title-extra"/>
    </template>
    <template v-if="$slots.actions" #actions>
      <slot name="actions"/>
    </template>
    <template v-if="$slots.footer" #footer>
      <slot name="footer"/>
    </template>
  </FeedbackQueueRow>
</template>
