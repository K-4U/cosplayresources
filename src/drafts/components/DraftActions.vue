<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import type {DraftSession} from '../useDraftSession'

defineProps<{
  session: DraftSession
  /** The explicit "save draft" button is busy (autosave has its own status line). */
  savingDraft?: boolean
  canPublish: boolean
  publishing: boolean
}>()

const emit = defineEmits<{
  saveDraft: []
  publish: []
}>()

const {t} = useI18n()
</script>

<template>
  <!-- A published item autosaves its changes as a draft, so it has no "save draft" button of its own. -->
  <v-btn
      v-if="!session.entity.isPublished.value"
      :loading="savingDraft"
      prepend-icon="mdi:content-save-outline"
      variant="text"
      @click="emit('saveDraft')"
  >
    {{ t('drafts.save.draft') }}
  </v-btn>
  <v-btn
      :disabled="!canPublish"
      :loading="publishing"
      color="primary"
      prepend-icon="mdi:publish"
      @click="emit('publish')"
  >
    {{ session.entity.isPublished.value ? t('drafts.publish.changes') : t('drafts.publish.label') }}
  </v-btn>
</template>
