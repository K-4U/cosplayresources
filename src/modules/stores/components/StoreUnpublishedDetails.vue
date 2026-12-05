<script lang="ts" setup>
import {useI18n} from 'vue-i18n'

/** Why a store went offline, for its owner: the reason, the moderator's note, and (a duplicate) the store it duplicates. */
defineProps<{
  store: {
    unpublishedReason?: string | null
    unpublishedNote?: string | null
    duplicateOfStoreId?: string | null
  }
}>()

const {t} = useI18n()
</script>

<template>
  <div class="text-sm">
    <p class="m-0">
      <span class="font-semibold">{{ t('stores.feedback.banner.reasonLabel') }}:</span>
      {{ t(`stores.feedback.unpublishReasons.${store.unpublishedReason}`) }}
    </p>
    <p v-if="store.unpublishedNote" class="m-0 mt-0.5 break-words whitespace-pre-wrap">
      <span class="font-semibold">{{ t('stores.feedback.banner.noteLabel') }}:</span>
      {{ store.unpublishedNote }}
    </p>
    <router-link v-if="store.duplicateOfStoreId" :to="`/stores/${store.duplicateOfStoreId}`" class="mt-1 inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2">
      {{ t('stores.feedback.banner.otherStore') }}
      <v-icon aria-hidden="true" size="15">mdi:arrow-right</v-icon>
    </router-link>
  </div>
</template>
