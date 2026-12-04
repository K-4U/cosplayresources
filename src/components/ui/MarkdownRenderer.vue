<script setup lang="ts">
import {computed, nextTick, ref, shallowRef} from 'vue'
import {useTheme} from 'vuetify'
import {MdPreview} from 'md-editor-v3'
import 'md-editor-v3/lib/style.css'
import {useMarkdownLanguage} from '@/composables/useMarkdownLanguage'
import {sanitizeMarkdownHtml, sanitizeMermaidSvg} from '@/utils/sanitizeMarkdown'
import {type MarkdownEmbed, mountEmbeds} from '@/utils/markdownEmbeds'
import EmbedPlaceholder from '@/components/embeds/EmbedPlaceholder.vue'
import ExternalImagePlaceholder from '@/components/embeds/ExternalImagePlaceholder.vue'
import {type MarkdownExternalImage, mountExternalImages} from '@/utils/externalImages'

const props = defineProps<{
  content: string
  compact?: boolean
  /** Lowers every heading by this many levels, for content that sits below the page's own headings. */
  headingOffset?: number
}>()

const theme = useTheme()
const language = useMarkdownLanguage()
const isDark = computed(() => theme.global.current.value.dark)
const root = ref<HTMLElement | null>(null)
const embeds = shallowRef<MarkdownEmbed[]>([])
const externalImages = shallowRef<MarkdownExternalImage[]>([])

/** After each render: headings are lowered and provider links become click-to-load placeholders. */
async function afterRender() {
  await nextTick()
  const container = root.value
  if (!container) return

  offsetHeadings(container)
  // Keep the placeholders whose spot is still on the page (a render that changed nothing keeps its DOM), add new ones.
  embeds.value = [...embeds.value.filter(embed => container.contains(embed.element)), ...mountEmbeds(container)]
  externalImages.value = [...externalImages.value.filter(image => container.contains(image.element)), ...mountExternalImages(container)]
}

/** md-editor's markdown-it config is global, so the offset is applied to this preview's own DOM after each render. */
function offsetHeadings(container: HTMLElement) {
  if (!props.headingOffset) return

  for (const heading of container.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6')) {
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
        :language="language"
        no-echarts
        no-highlight
        no-katex
        no-mermaid
        :model-value="content"
        :sanitize="sanitizeMarkdownHtml"
        :sanitize-mermaid="sanitizeMermaidSvg"
        :theme="isDark ? 'dark' : 'light'"
        @on-html-changed="afterRender"
    />
    <Teleport v-for="(embed, index) in embeds" :key="`${index}-${embed.url}`" :to="embed.element">
      <EmbedPlaceholder :title="embed.title" :url="embed.url"/>
    </Teleport>
    <Teleport v-for="(image, index) in externalImages" :key="`${index}-${image.url}`" :to="image.element">
      <ExternalImagePlaceholder :alt="image.alt" :url="image.url"/>
    </Teleport>
  </div>
</template>
