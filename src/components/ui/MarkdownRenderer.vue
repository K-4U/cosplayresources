<script setup lang="ts">
import {computed} from 'vue'
import {marked} from 'marked'
import DOMPurify from 'dompurify'

const props = defineProps<{
  content: string
  compact?: boolean
}>()

const html = computed(() => {
  if (!props.content?.trim()) return ''
  const raw = marked.parse(props.content) as string
  return DOMPurify.sanitize(raw, {
    // Allow safe HTML, strip all event handlers and JS
    ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'del', 's', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'a', 'hr', 'img'],
    ALLOWED_ATTR: ['href', 'title', 'alt', 'src'],
    FORCE_BODY: false,
    RETURN_DOM: false,
  })
})
</script>

<template>
  <div :class="['md-renderer', {'md-renderer--compact': compact}]" v-html="html"/>
</template>

<style scoped>
.md-renderer :deep(p) {
  margin: 0 0 0.6em;
}

.md-renderer :deep(p:last-child) {
  margin-bottom: 0;
}

.md-renderer :deep(h1),
.md-renderer :deep(h2),
.md-renderer :deep(h3) {
  font-weight: 600;
  margin: 0.8em 0 0.3em;
  line-height: 1.3;
}

.md-renderer :deep(ul),
.md-renderer :deep(ol) {
  padding-left: 1.4em;
  margin: 0 0 0.6em;
}

.md-renderer :deep(li) {
  margin-bottom: 0.2em;
}

.md-renderer :deep(blockquote) {
  border-left: 3px solid rgb(var(--v-theme-primary));
  padding: 4px 12px;
  margin: 0.5em 0;
  opacity: 0.75;
  font-style: italic;
}

.md-renderer :deep(pre) {
  background: rgba(128, 128, 128, 0.12);
  padding: 10px 14px;
  border-radius: 8px;
  overflow-x: auto;
  margin: 0.5em 0;
}

.md-renderer :deep(code) {
  background: rgba(128, 128, 128, 0.15);
  padding: 0.1em 0.35em;
  border-radius: 4px;
  font-family: ui-monospace, monospace;
  font-size: 0.88em;
}

.md-renderer :deep(pre code) {
  background: none;
  padding: 0;
}

.md-renderer :deep(a) {
  color: rgb(var(--v-theme-primary));
  word-break: break-word;
}

.md-renderer :deep(hr) {
  border: none;
  border-top: 1px solid rgba(128, 128, 128, 0.3);
  margin: 0.8em 0;
}

.md-renderer :deep(strong) { font-weight: 600; }
.md-renderer :deep(em) { font-style: italic; }
.md-renderer :deep(del) { text-decoration: line-through; }

.md-renderer--compact :deep(h1),
.md-renderer--compact :deep(h2),
.md-renderer--compact :deep(h3) {
  font-size: 1em;
}
</style>
