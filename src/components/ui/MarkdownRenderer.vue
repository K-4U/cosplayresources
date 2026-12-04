<script setup lang="ts">
import {computed, nextTick, ref} from 'vue'
import {useTheme} from 'vuetify'
import {MdPreview} from 'md-editor-v3'
import 'md-editor-v3/lib/style.css'

const props = defineProps<{
  content: string
  compact?: boolean
  /** Lowers every heading by this many levels, for content that sits below the page's own headings. */
  headingOffset?: number
}>()

const theme = useTheme()
const isDark = computed(() => theme.global.current.value.dark)
const root = ref<HTMLElement | null>(null)

/** md-editor's markdown-it config is global, so the offset is applied to this preview's own DOM after each render. */
async function offsetHeadings() {
  await nextTick()
  if (!props.headingOffset || !root.value) return

  for (const heading of root.value.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6')) {
    if (heading.dataset.offset) continue

    const replacement = document.createElement(`h${Math.min(6, Number(heading.tagName[1]) + props.headingOffset)}`)
    replacement.id = heading.id
    replacement.className = heading.className
    replacement.dataset.offset = 'true'
    replacement.innerHTML = heading.innerHTML
    heading.replaceWith(replacement)
  }
}
</script>

<template>
  <div ref="root" :class="compact ? '[&_:is(h1,h2,h3)]:text-[1em]!' : ''">
    <MdPreview
        no-echarts
        no-highlight
        no-katex
        no-mermaid
        :model-value="content"
        :theme="isDark ? 'dark' : 'light'"
        @on-html-changed="offsetHeadings"
    />
  </div>
</template>
