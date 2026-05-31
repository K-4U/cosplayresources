<script setup lang="ts">
import {computed, nextTick, ref} from 'vue'
import {useTheme} from 'vuetify'
import {useI18n} from 'vue-i18n'
import {marked} from 'marked'
import DOMPurify from 'dompurify'

const props = withDefaults(defineProps<{
  modelValue: string
  disabled?: boolean
  placeholder?: string
  allowImages?: boolean
  onImageUpload?: (file: File) => Promise<string>
}>(), {
  allowImages: false,
})

const emit = defineEmits<{
  'update:modelValue': [string]
}>()

const theme = useTheme()
const {locale, t} = useI18n()
const isDark = computed(() => theme.current.value.dark)
const showLanguageWarning = computed(() => locale.value !== 'en')

type Mode = 'write' | 'preview'

type FormatAction = {
  icon: string
  title: string
  before: string
  after: string
  linePrefix?: boolean
}

const mode = ref<Mode>('write')
const textareaRef = ref<HTMLTextAreaElement | null>(null)
const imageFileInput = ref<HTMLInputElement | null>(null)
const uploadingImage = ref(false)
const imageTooLarge = ref(false)

const previewHtml = computed(() => {
  if (!props.modelValue.trim()) return ''
  const raw = marked.parse(props.modelValue) as string
  const sanitized = props.allowImages ? raw : raw.replace(/<img[^>]*>/gi, '')
  return DOMPurify.sanitize(sanitized)
})

const toolbarActions: (FormatAction | null)[] = [
  {icon: 'mdi:format-bold', title: 'Bold', before: '**', after: '**'},
  {icon: 'mdi:format-italic', title: 'Italic', before: '_', after: '_'},
  {icon: 'mdi:format-strikethrough', title: 'Strikethrough', before: '~~', after: '~~'},
  null,
  {icon: 'mdi:format-header-2', title: 'Heading', before: '## ', after: '', linePrefix: true},
  {icon: 'mdi:format-list-bulleted', title: 'Bullet list', before: '- ', after: '', linePrefix: true},
  {icon: 'mdi:format-list-numbered', title: 'Numbered list', before: '1. ', after: '', linePrefix: true},
  {icon: 'mdi:format-quote-close', title: 'Quote', before: '> ', after: '', linePrefix: true},
  null,
  {icon: 'mdi:code-tags', title: 'Inline code', before: '`', after: '`'},
  {icon: 'mdi:link-variant', title: 'Link', before: '[', after: '](url)'},
]

function applyFormat(action: FormatAction) {
  const el = textareaRef.value
  if (!el || props.disabled) return

  const start = el.selectionStart
  const end = el.selectionEnd
  const value = props.modelValue
  const selected = value.slice(start, end)

  let newValue: string
  let newCursorStart: number
  let newCursorEnd: number

  if (action.linePrefix && !selected) {
    const lineStart = value.lastIndexOf('\n', start - 1) + 1
    newValue = value.slice(0, lineStart) + action.before + value.slice(lineStart)
    newCursorStart = newCursorEnd = start + action.before.length
  } else if (action.linePrefix && selected) {
    newValue = value.slice(0, start) + action.before + selected + value.slice(end)
    newCursorStart = start + action.before.length
    newCursorEnd = newCursorStart + selected.length
  } else {
    newValue = value.slice(0, start) + action.before + selected + action.after + value.slice(end)
    newCursorStart = start + action.before.length
    newCursorEnd = newCursorStart + selected.length
  }

  emit('update:modelValue', newValue)
  nextTick(() => {
    el.focus()
    el.setSelectionRange(newCursorStart, newCursorEnd)
  })
}

function insertText(text: string) {
  const el = textareaRef.value
  if (!el || props.disabled) return

  const start = el.selectionStart
  const end = el.selectionEnd
  const value = props.modelValue
  const newValue = value.slice(0, start) + text + value.slice(end)
  const cursor = start + text.length

  emit('update:modelValue', newValue)
  nextTick(() => {
    el.focus()
    el.setSelectionRange(cursor, cursor)
  })
}

function triggerImageUpload() {
  if (!props.allowImages || !props.onImageUpload || props.disabled) return
  imageFileInput.value?.click()
}

async function handleImageSelection(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file || !props.onImageUpload) {
    input.value = ''
    return
  }

  if (file.size > 5 * 1024 * 1024) {
    imageTooLarge.value = true
    input.value = ''
    setTimeout(() => {
      imageTooLarge.value = false
    }, 1500)
    return
  }

  uploadingImage.value = true
  imageTooLarge.value = false

  try {
    const url = await props.onImageUpload(file)
    insertText(`![](${url})`)
  } finally {
    uploadingImage.value = false
    input.value = ''
  }
}
</script>

<template>
  <div :class="['bio-editor', {'bio-editor--dark': isDark, 'bio-editor--disabled': disabled}]">
    <div class="bio-editor__toolbar">
      <template v-for="(action, i) in toolbarActions" :key="i">
        <div v-if="action === null" class="bio-editor__sep"/>
        <v-btn
            v-else
            :disabled="disabled || mode === 'preview'"
            :title="action.title"
            density="compact"
            icon
            size="small"
            variant="text"
            @mousedown.prevent="applyFormat(action)"
        >
          <v-icon size="18">{{ action.icon }}</v-icon>
        </v-btn>
      </template>

      <template v-if="allowImages">
        <div class="bio-editor__sep"/>
        <v-btn
            :disabled="disabled || mode === 'preview' || uploadingImage || imageTooLarge"
            :title="imageTooLarge ? 'Image must be 5MB or smaller' : 'Upload image'"
            density="compact"
            icon
            size="small"
            variant="text"
            @click="triggerImageUpload"
        >
          <v-icon size="18">mdi:image-plus</v-icon>
        </v-btn>
      </template>

      <v-spacer/>

      <v-btn-toggle v-model="mode" density="compact" mandatory rounded="pill" variant="outlined">
        <v-btn class="font-weight-regular text-none" size="x-small" value="write">
          <v-icon size="14" start>mdi:pencil</v-icon>
          {{ t('common.write') }}
        </v-btn>
        <v-btn class="font-weight-regular text-none" size="x-small" value="preview">
          <v-icon size="14" start>mdi:eye</v-icon>
          {{ t('common.preview') }}
        </v-btn>
      </v-btn-toggle>
    </div>

    <v-divider/>

    <v-alert
        v-if="showLanguageWarning"
        :text="t('common.languageWarning')"
        class="rounded-0"
        density="compact"
        icon="mdi:earth"
        type="info"
        variant="tonal"
    />

    <input
        v-if="allowImages"
        ref="imageFileInput"
        accept="image/*"
        style="display:none"
        type="file"
        @change="handleImageSelection"
    >

    <textarea
        v-show="mode === 'write'"
        ref="textareaRef"
        :disabled="disabled"
        :placeholder="placeholder"
        :value="modelValue"
        class="bio-editor__textarea"
        @input="emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
    />

    <div v-if="mode === 'preview'" class="bio-editor__preview">
      <div v-if="previewHtml" class="bio-preview-content" v-html="previewHtml"/>
      <p v-else class="text-medium-emphasis text-body-2 ma-0">{{ t('common.previewEmpty') }}</p>
    </div>
  </div>
</template>

<style scoped>
.bio-editor {
  border: 1px solid rgba(128, 128, 128, 0.3);
  border-radius: 12px;
  overflow: hidden;
  transition: border-color 0.2s ease;
}

.bio-editor:focus-within {
  border-color: rgb(var(--v-theme-primary));
}

.bio-editor--disabled {
  opacity: 0.6;
  pointer-events: none;
}

.bio-editor__toolbar {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 6px 10px;
  background: rgba(128, 128, 128, 0.06);
}

.bio-editor__sep {
  width: 1px;
  height: 18px;
  background: rgba(128, 128, 128, 0.3);
  margin: 0 4px;
  flex-shrink: 0;
}

.bio-editor__textarea {
  display: block;
  width: 100%;
  min-height: 160px;
  padding: 14px 16px;
  background: transparent;
  color: inherit;
  font-family: inherit;
  font-size: 14px;
  line-height: 1.65;
  border: none;
  outline: none;
  resize: vertical;
  box-sizing: border-box;
}

.bio-editor__textarea::placeholder {
  color: rgba(128, 128, 128, 0.55);
}

.bio-editor__preview {
  min-height: 160px;
  padding: 14px 16px;
  font-size: 14px;
  line-height: 1.65;
}

.bio-preview-content :deep(h1),
.bio-preview-content :deep(h2),
.bio-preview-content :deep(h3) {
  font-weight: 600;
  margin-top: 0.6em;
  margin-bottom: 0.3em;
}

.bio-preview-content :deep(p) {
  margin-top: 0;
  margin-bottom: 0.6em;
}

.bio-preview-content :deep(p:last-child) {
  margin-bottom: 0;
}

.bio-preview-content :deep(ul),
.bio-preview-content :deep(ol) {
  padding-left: 1.4em;
  margin-bottom: 0.6em;
}

.bio-preview-content :deep(blockquote) {
  border-left: 3px solid rgb(var(--v-theme-primary));
  padding-left: 12px;
  margin: 0.4em 0;
  opacity: 0.8;
}

.bio-preview-content :deep(code) {
  background: rgba(128, 128, 128, 0.15);
  padding: 0.1em 0.35em;
  border-radius: 4px;
  font-family: ui-monospace, monospace;
  font-size: 0.88em;
}

.bio-preview-content :deep(a) {
  color: rgb(var(--v-theme-primary));
  text-decoration: underline;
}

.bio-preview-content :deep(img) {
  max-width: 100%;
  border-radius: 12px;
  margin: 0.8rem 0;
}

.bio-preview-content :deep(hr) {
  border: none;
  border-top: 1px solid rgba(128, 128, 128, 0.3);
  margin: 0.8em 0;
}

.bio-preview-content :deep(strong) {
  font-weight: 600;
}
</style>
