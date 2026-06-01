<script setup lang="ts">
import {computed, useId} from 'vue'
import {useI18n} from 'vue-i18n'
import {useTheme} from 'vuetify'
import type {ToolbarNames} from 'md-editor-v3'
import {MdEditor} from 'md-editor-v3'
import 'md-editor-v3/lib/style.css'
import {Emoji, Mark} from '@vavt/v3-extension'
import '@vavt/v3-extension/lib/asset/Emoji.css'
import '@vavt/v3-extension/lib/asset/Mark.css'

const props = withDefaults(defineProps<{
  modelValue: string
  allowImages?: boolean
  onImageUpload?: (file: File) => Promise<string>
  disabled?: boolean
  placeholder?: string
}>(), {
  allowImages: false,
})

const emit = defineEmits<{
  'update:modelValue': [string]
}>()

const {locale} = useI18n()
const theme = useTheme()
const isDark = computed(() => theme.global.current.value.dark)
const editorId = `markdown-editor-${useId().replace(/:/g, '')}`
const value = computed({
  get: () => props.modelValue,
  set: (nextValue: string) => emit('update:modelValue', nextValue),
})

/** Map app locale to md-editor-v3 language key */
const editorLanguage = computed(() => locale.value === 'nl' ? 'nl-NL' : 'en-US')

const toolbars = computed(() => ([
  'bold',
  'italic',
  'strikeThrough',
  0,  // Mark (highlight)
  '-',
  'title',
  'quote',
  'unorderedList',
  'orderedList',
  '-',
  'table',
  'codeRow',
  'code',
  'link',
  ...(props.allowImages ? ['image'] : []),
  1,  // Emoji
  '-',
  'prettier',
  '=',
  'previewOnly',
] as ToolbarNames[]))

async function handleUploadImg(files: File[], callback: (urls: string[]) => void) {
  if (!props.allowImages || !props.onImageUpload || files.length === 0) {
    callback([])
    return
  }
  const urls = await Promise.all(files.map((file) => props.onImageUpload!(file)))
  callback(urls)
}
</script>

<template>
  <div class="markdown-editor-wrapper">
    <MdEditor
        :id="editorId"
        v-model="value"
        :disabled="disabled"
        :language="editorLanguage"
        :no-upload-img="!allowImages || !onImageUpload"
        :on-upload-img="handleUploadImg"
        :placeholder="placeholder"
        :preview="false"
        :theme="isDark ? 'dark' : 'light'"
        :toolbars="toolbars"
    >
      <template #defToolbars>
        <Mark/>
        <Emoji/>
      </template>
    </MdEditor>
  </div>
</template>

<style scoped>
.markdown-editor-wrapper {
  border-radius: 16px;
}
</style>
