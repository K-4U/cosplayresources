<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import DraftActions from '@/drafts/components/DraftActions.vue'
import DraftPublicationPanel from '@/drafts/components/DraftPublicationPanel.vue'
import DraftStatusLine from '@/drafts/components/DraftStatusLine.vue'
import type {DraftSession} from '@/drafts/useDraftSession'
import MarkdownEditor from '@/components/ui/MarkdownEditor.vue'

defineProps<{
  /** The news item's working copy: drives the status line, the publication card and the buttons. */
  session: DraftSession
  /** One message for the whole form, shown while the title or the content is missing. */
  validationError?: string
  loading?: boolean
  canPublish: boolean
  onImageUpload: (file: File) => Promise<string>
}>()

const emit = defineEmits<{
  publish: []
  saveDraft: []
  unpublish: []
  discard: []
  cancel: []
}>()

const title = defineModel<string>('title', {required: true})
const summary = defineModel<string>('summary', {required: true})
const content = defineModel<string>('content', {required: true})

const {t} = useI18n()
</script>

<template>
  <div class="flex flex-col gap-4">
    <DraftStatusLine :session="session"/>

    <v-text-field
        v-model="title"
        :disabled="loading"
        :label="t('news.field.title')"
        required
        variant="outlined"
    />

    <v-textarea
        v-model="summary"
        :disabled="loading"
        :hint="t('news.field.summary.hint')"
        :label="t('news.field.summary.label')"
        auto-grow
        persistent-hint
        rows="3"
        variant="outlined"
    />

    <div>
      <div class="text-xs text-medium-emphasis mb-1 ml-1">{{ t('news.field.content') }}</div>
      <MarkdownEditor
          v-model="content"
          :allow-images="true"
          :aria-label="t('news.field.content')"
          :disabled="loading"
          :on-image-upload="onImageUpload"
          :placeholder="t('news.field.content')"
      />
    </div>

    <DraftPublicationPanel :session="session" allow-delete-draft @discard="emit('discard')" @unpublish="emit('unpublish')"/>

    <v-alert v-if="validationError" type="error" variant="tonal">{{ validationError }}</v-alert>

    <div class="flex flex-wrap justify-end gap-3">
      <v-btn prepend-icon="mdi:close"
          :disabled="loading"
          @click="emit('cancel')"
      >
        {{ t('common.cancel') }}
      </v-btn>
      <DraftActions :session="session" :can-publish="canPublish" :publishing="!!loading" @publish="emit('publish')" @save-draft="emit('saveDraft')"/>
    </div>
  </div>
</template>
