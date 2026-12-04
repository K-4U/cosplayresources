<script setup lang="ts">
import {ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import MarkdownEditor from '../../../components/ui/MarkdownEditor.vue'

const props = defineProps<{
  initialContent?: string
  loading?: boolean
  placeholder?: string
  submitLabel?: string
  showCancel?: boolean
  startExpanded?: boolean
}>()

const {t} = useI18n()

const emit = defineEmits<{
  submit: [content: string]
  cancel: []
}>()

const content = ref(props.initialContent ?? '')
const expanded = ref(!!props.initialContent || !!props.startExpanded)

// Sync if parent changes initialContent (e.g. quote inserted)
watch(() => props.initialContent, (val) => {
  if (val !== undefined) {
    content.value = val
    if (val) expanded.value = true
  }
})

function handleSubmit() {
  if (!content.value.trim() || props.loading) return
  emit('submit', content.value)
  content.value = ''
  expanded.value = false
}

function handleCancel() {
  content.value = ''
  expanded.value = false
  emit('cancel')
}

function expand() {
  expanded.value = true
}
</script>

<template>
  <div>
    <!-- Collapsed: simple text field -->
    <v-text-field
        v-if="!expanded"
        :placeholder="placeholder ?? t('comments.placeholder')"
        class="cursor-text [&_input]:cursor-text!"
        density="comfortable"
        hide-details
        readonly
        rounded="lg"
        variant="outlined"
        @click="expand"
    />

    <!-- Expanded: full markdown editor + actions -->
    <template v-else>
      <!-- It only exists once expanded (a click on the field, reply, quote or edit): the cursor goes straight in. -->
      <MarkdownEditor
          v-model="content"
          auto-focus
          :aria-label="placeholder ?? t('comments.placeholder')"
          :disabled="loading"
          :placeholder="placeholder ?? t('comments.placeholder')"
          variant="compact"
          style="min-height: unset"
      />
      <div class="flex items-center gap-2 mt-2">
        <v-btn prepend-icon="mdi:send-outline"
            :disabled="!content.trim()"
            :loading="loading"
           
            color="primary"
            density="comfortable"
            size="small"
            @click="handleSubmit"
        >
          {{ submitLabel ?? t('comments.post') }}
        </v-btn>
        <v-btn prepend-icon="mdi:close"
            density="comfortable"
            size="small"
            @click="handleCancel"
        >
          {{ t('common.cancel') }}
        </v-btn>
      </div>
    </template>
  </div>
</template>
