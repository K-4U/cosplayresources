<script setup lang="ts">
import {computed} from 'vue'
import {useTheme} from 'vuetify'
import type {MarkdownItConfigPlugin} from 'md-editor-v3'
import {MdPreview} from 'md-editor-v3'
import 'md-editor-v3/lib/style.css'
import markdownItMark from 'markdown-it-mark'
import {full as markdownItEmoji} from 'markdown-it-emoji'

const props = defineProps<{
  content: string
  compact?: boolean
}>()

const theme = useTheme()
const isDark = computed(() => theme.global.current.value.dark)

function markdownItPlugins(plugins: MarkdownItConfigPlugin[]) {
  return [
    ...plugins,
    {type: 'mark', plugin: markdownItMark, options: {}},
    {type: 'emoji', plugin: markdownItEmoji, options: {}},
  ]
}
</script>

<template>
  <div :class="{'md-compact': compact}">
    <MdPreview
        :markdown-it-plugins="markdownItPlugins"
        :model-value="content"
        :theme="isDark ? 'dark' : 'light'"
    />
  </div>
</template>

<style scoped>
.md-compact :deep(h1),
.md-compact :deep(h2),
.md-compact :deep(h3) {
  font-size: 1em;
}
</style>
