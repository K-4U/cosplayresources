<script setup lang="ts">
import {ref, watch} from 'vue'
import MarkdownEditor from '../../../components/ui/MarkdownEditor.vue'

const props = defineProps<{
  initialContent?: string
  loading?: boolean
  placeholder?: string
  submitLabel?: string
  showCancel?: boolean
}>()

const emit = defineEmits<{
  submit: [content: string]
  cancel: []
}>()

const content = ref(props.initialContent ?? '')

// Sync if parent changes initialContent (e.g. quote inserted)
watch(() => props.initialContent, (val) => {
  if (val !== undefined) content.value = val
})

function handleSubmit() {
  if (!content.value.trim() || props.loading) return
  emit('submit', content.value)
  content.value = ''
}
</script>

<template>
  <div class="comment-editor">
    <MarkdownEditor
        v-model="content"
        :disabled="loading"
        :placeholder="placeholder ?? 'Write a comment…'"
        style="min-height: unset"
    />
    <div class="d-flex align-center gap-2 mt-2">
      <v-btn
          :disabled="!content.trim()"
          :loading="loading"
          class="text-none px-5"
          color="primary"
          density="comfortable"
          rounded="xl"
          size="small"
          variant="flat"
          @click="handleSubmit"
      >
        {{ submitLabel ?? 'Post Comment' }}
      </v-btn>
      <v-btn
          v-if="showCancel"
          class="text-none"
          density="comfortable"
          rounded="xl"
          size="small"
          variant="text"
          @click="emit('cancel')"
      >
        Cancel
      </v-btn>
    </div>
  </div>
</template>
