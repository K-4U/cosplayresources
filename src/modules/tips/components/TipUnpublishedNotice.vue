<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import {isPublished} from '@/drafts/published'

/** What an editor needs to know on a tip that a moderator took offline after a report: it is not public, and why. Words and an icon. */
defineProps<{
  tip: {published?: boolean | null; unpublishedReason?: string | null; unpublishedNote?: string | null}
}>()

const {t} = useI18n()
</script>

<template>
  <div v-if="!isPublished(tip) && tip.unpublishedReason" class="mb-8 flex items-start gap-3 rounded-lg border border-error/35 bg-error/6 p-4" role="status">
    <v-icon aria-hidden="true" class="mt-0.5" icon="mdi:eye-off-outline" size="24"/>
    <div class="min-w-0 grow">
      <p class="m-0 font-bold">{{ t('tips.feedback.banner.title') }}</p>
      <p class="m-0 mt-0.5 text-sm text-medium-emphasis">{{ t('tips.feedback.banner.text') }}</p>
      <p class="m-0 mt-2 text-sm">
        <span class="font-bold">{{ t('tips.feedback.banner.reasonLabel') }}:</span>
        {{ t(`tips.feedback.unpublishReasons.${tip.unpublishedReason}`) }}
      </p>
      <p v-if="tip.unpublishedNote" class="m-0 mt-0.5 text-sm break-words whitespace-pre-wrap">
        <span class="font-bold">{{ t('tips.feedback.banner.noteLabel') }}:</span>
        {{ tip.unpublishedNote }}
      </p>
    </div>
  </div>
</template>
