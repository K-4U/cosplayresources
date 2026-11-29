<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import MarkdownEditor from '../../../components/ui/MarkdownEditor.vue'
import type {NewsFormValues} from '@/modules/news/composables/useNewsForm'
import {useNewsForm} from '@/modules/news/composables/useNewsForm'

const props = defineProps<{
  /** The item being edited; absent when adding. */
  newsItem?: Schema['NewsItem']['type']
  loading?: boolean
}>()

const emit = defineEmits<{
  submit: [payload: NewsFormValues]
  cancel: []
}>()

const {t} = useI18n()
const {title, summary, content, published, validationError, handleSubmit} = useNewsForm(props.newsItem)

const submit = handleSubmit(values => emit('submit', values))
</script>

<template>
  <div class="flex flex-col gap-4">
    <v-text-field
        v-model="title"
        :disabled="loading"
        :label="t('news.fieldTitle')"
        required
        variant="outlined"
    />

    <v-textarea
        v-model="summary"
        :disabled="loading"
        :hint="t('news.fieldSummaryHint')"
        :label="t('news.fieldSummary')"
        auto-grow
        persistent-hint
        rows="3"
        variant="outlined"
    />

    <div>
      <div class="text-xs text-medium-emphasis mb-1 ml-1">{{ t('news.fieldContent') }}</div>
      <MarkdownEditor
          v-model="content"
          :aria-label="t('news.fieldContent')"
          :disabled="loading"
          :placeholder="t('news.fieldContent')"
      />
    </div>

    <v-switch
        v-model="published"
        :disabled="loading"
        :label="t('news.fieldPublished')"
        color="primary"
        hide-details
        inset
    />

    <v-alert v-if="validationError" type="error" variant="tonal">{{ validationError }}</v-alert>

    <div class="flex justify-end gap-3">
      <v-btn
          :disabled="loading"
          @click="emit('cancel')"
      >
        {{ t('common.cancel') }}
      </v-btn>
      <v-btn
          :loading="loading"
          color="primary"
          prepend-icon="mdi:content-save"
          @click="submit"
      >
        {{ t('news.saveNews') }}
      </v-btn>
    </div>
  </div>
</template>
