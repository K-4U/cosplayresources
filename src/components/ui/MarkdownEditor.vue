<script setup lang="ts">
import type {VNode} from 'vue'
import {computed, h, useId} from 'vue'
import {useI18n} from 'vue-i18n'
import {useTheme} from 'vuetify'
import type {MarkdownItConfigPlugin, ToolbarNames} from 'md-editor-v3'
import {MdEditor} from 'md-editor-v3'
import 'md-editor-v3/lib/style.css'
import markdownItMark from 'markdown-it-mark'
import {full as markdownItEmoji} from 'markdown-it-emoji'
import {useSettingsStore} from '../../stores/settings'
import MarkdownHighlightTool from './MarkdownHighlightTool.vue'
import MarkdownEmojiTool from './MarkdownEmojiTool.vue'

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

const {t} = useI18n()
const theme = useTheme()
const isDark = computed(() => theme.global.current.value.dark)
const editorId = `markdown-editor-${useId().replace(/:/g, '')}`
const value = computed({
  get: () => props.modelValue,
  set: (nextValue: string) => emit('update:modelValue', nextValue),
})

const defToolbars = [h(MarkdownHighlightTool), h(MarkdownEmojiTool)] as unknown as VNode

const toolbars = computed(() => ([
  'bold',
  'italic',
  'strikeThrough',
  0,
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
  1,
  '-',
  'prettier',
  '=',
  'previewOnly',
] as ToolbarNames[]))

const settings = useSettingsStore()
const showLanguageWarning = computed(() => settings.language !== 'en')

function markdownItPlugins(plugins: MarkdownItConfigPlugin[]) {
  return [
    ...plugins,
    {type: 'mark', plugin: markdownItMark, options: {}},
    {type: 'emoji', plugin: markdownItEmoji, options: {}},
  ]
}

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
        :def-toolbars="defToolbars"
        :disabled="disabled"
        :markdown-it-plugins="markdownItPlugins"
        :no-upload-img="!allowImages || !onImageUpload"
        :on-upload-img="handleUploadImg"
        :placeholder="placeholder"
        :preview="false"
        :theme="isDark ? 'dark' : 'light'"
        :toolbars="toolbars"
        language="en-US"
    />

    <v-alert
        v-if="showLanguageWarning"
        :text="t('common.languageWarning')"
        class="mt-3"
        density="compact"
        icon="mdi:earth"
        type="info"
        variant="tonal"
    />
  </div>
</template>

<style scoped>
.markdown-editor-wrapper {
  border-radius: 16px;
}
</style>
