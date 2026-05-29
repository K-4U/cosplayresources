<script lang="ts" setup>
import {ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import MarkdownEditor from '../../../components/ui/MarkdownEditor.vue'

const props = defineProps<{
  initialTitle?: string
  initialSummary?: string
  initialContent?: string
  initialPublished?: boolean
  loading?: boolean
}>()

const emit = defineEmits<{
  submit: [payload: { title: string; summary: string; content: string; published: boolean }]
  cancel: []
}>()

const {t} = useI18n()

const title = ref('')
const summary = ref('')
const content = ref('')
const published = ref(false)
const validationError = ref('')

watch(() => [props.initialTitle, props.initialSummary, props.initialContent, props.initialPublished] as const, ([nextTitle, nextSummary, nextContent, nextPublished]) => {
  title.value = nextTitle ?? ''
  summary.value = nextSummary ?? ''
  content.value = nextContent ?? ''
  published.value = nextPublished ?? false
}, {immediate: true})

function handleSubmit() {
  if (!title.value.trim() || !content.value.trim()) {
    validationError.value = t('news.validationRequired')
    return
  }

  validationError.value = ''
  emit('submit', {
    title: title.value.trim(),
    summary: summary.value.trim(),
    content: content.value.trim(),
    published: published.value,
  })
}
</script>

<template>
  <div class="d-flex flex-column ga-4">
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
      <div class="text-caption text-medium-emphasis mb-1 ml-1">{{ t('news.fieldContent') }}</div>
      <MarkdownEditor
          v-model="content"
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

    <div class="d-flex justify-end ga-3">
      <v-btn
          :disabled="loading"
          class="text-none"
          variant="tonal"
          @click="emit('cancel')"
      >
        {{ t('common.cancel') }}
      </v-btn>
      <v-btn
          :loading="loading"
          class="text-none"
          color="primary"
          prepend-icon="mdi:content-save"
          rounded="xl"
          @click="handleSubmit"
      >
        {{ t('news.saveNews') }}
      </v-btn>
    </div>
  </div>
</template>
