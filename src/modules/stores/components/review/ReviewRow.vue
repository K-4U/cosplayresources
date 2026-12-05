<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import type {ReviewKind, StoreRecord} from '../../composables/useReviewQueue'
import {REVIEW_KIND_ICON} from '../../utils/reviewKinds'
import {formatDate} from '@/utils/dateFormat'

/**
 * The shell of ONE row in the moderators' queue: what it is, which store, when. Each kind brings its own body (default
 * slot) and its own decide buttons (`actions` slot).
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
  <v-card class="p-4">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="min-w-0 flex-1">
        <p class="m-0 flex items-center gap-1 text-xs font-bold tracking-wider text-medium-emphasis uppercase">
          <v-icon :icon="REVIEW_KIND_ICON[kind]" color="primary" size="16"/>
          {{ t(`stores.review.kinds.${kind}`) }}
        </p>
        <p class="m-0 mt-1 text-sm font-bold">
          <router-link :to="`/stores/${storeId}`" class="text-primary">{{ storeName }}</router-link>
          <slot name="title-extra"/>
        </p>
        <p class="m-0 mt-1 text-xs text-medium-emphasis">{{ formatDate(createdAt) }}</p>
        <div class="mt-2 text-sm">
          <slot/>
        </div>
      </div>
      <div v-if="$slots.actions" class="shrink-0">
        <slot name="actions"/>
      </div>
    </div>
    <slot name="footer"/>
  </v-card>
</template>
