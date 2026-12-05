<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {useProfileCache} from '@/composables/useProfileCache'
import {formatDate} from '@/utils/dateFormat'
import type {StoreRecord} from '../../composables/useReviewQueue'
import type {StoreReportRecord} from '../../composables/useStoreFeedback'

/** A report that was already decided: the reason, what came of it, who handled it and the moderator's note. */
const props = defineProps<{
  item: StoreReportRecord
  stores: Map<string, StoreRecord>
}>()

const {t} = useI18n()
const storeName = computed(() => props.stores.get(props.item.storeId)?.name || props.item.storeId)
const confirmed = computed(() => props.item.status === 'confirmed')

const {profile: handler, missing: handlerGone} = useProfileCache(() => props.item.decidedBy)
const {profile: reporter, missing: reporterGone} = useProfileCache(() => props.item.owner)
const nameOf = (profile: typeof handler.value, gone: boolean) =>
  profile?.nickname || profile?.username || (gone ? t('comments.deletedUser') : t('comments.anonymous'))
const handlerName = computed(() => nameOf(handler.value, handlerGone.value))
const reporterName = computed(() => nameOf(reporter.value, reporterGone.value))
</script>

<template>
  <v-card class="p-4" data-testid="handled-report">
    <div class="flex flex-wrap items-center gap-2">
      <v-chip :color="confirmed ? 'success' : undefined" size="x-small" variant="tonal">
        {{ t(`stores.review.handled.status.${item.status}`) }}
      </v-chip>
      <v-chip size="x-small" variant="tonal">{{ t(`stores.feedback.reasons.${item.reason}`) }}</v-chip>
      <router-link :to="`/stores/${item.storeId}`" class="text-sm font-bold text-primary">{{ storeName }}</router-link>
    </div>

    <p v-if="item.duplicateOfStoreId" class="m-0 mt-2 text-sm">
      {{ t('stores.review.duplicateOf') }}
      <router-link :to="`/stores/${item.duplicateOfStoreId}`" class="text-primary">{{ stores.get(item.duplicateOfStoreId)?.name || item.duplicateOfStoreId }}</router-link>
    </p>
    <p class="m-0 mt-2 text-xs text-medium-emphasis">{{ t('stores.review.handled.reportedBy', {name: reporterName, date: formatDate(item.createdAt)}) }}</p>
    <p v-if="item.note" class="m-0 mt-1 text-sm">{{ item.note }}</p>

    <div class="mt-3 border-t border-line pt-3 text-sm">
      <p class="m-0 text-xs text-medium-emphasis">{{ t('stores.review.handled.handledBy', {name: handlerName, date: formatDate(item.decidedAt)}) }}</p>
      <p v-if="item.decisionNote" class="m-0 mt-1">
        <span class="font-bold">{{ t('stores.review.handled.moderatorNote') }}</span> {{ item.decisionNote }}
      </p>
    </div>
  </v-card>
</template>
