<script setup lang="ts">
import {computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useTheme} from 'vuetify'
import type {ToolbarNames} from 'md-editor-v3'
import {MdEditor} from 'md-editor-v3'
import 'md-editor-v3/lib/style.css'
import {useMarkdownLanguage} from '@/composables/useMarkdownLanguage'
import {sanitizeMarkdownHtml, sanitizeMermaidSvg} from '@/utils/sanitizeMarkdown'
import {findExternalImages} from '@/utils/externalImages'
import '@/plugins/mdEditorCropper'
import {Emoji, Mark} from '@vavt/v3-extension'
import '@vavt/v3-extension/lib/asset/Emoji.css'
import '@vavt/v3-extension/lib/asset/Mark.css'

const props = withDefaults(defineProps<{
  modelValue: string
  allowImages?: boolean
  onImageUpload?: (file: File) => Promise<string>
  disabled?: boolean
  placeholder?: string
  ariaLabel?: string
  variant?: 'full' | 'compact'
  /** Put the cursor in the text area when the editor appears (for an editor opened by a click). */
  autoFocus?: boolean
}>(), {
  allowImages: false,
  autoFocus: false,
  variant: 'full',
})

const emit = defineEmits<{
  'update:modelValue': [string]
}>()

const {t} = useI18n()
const theme = useTheme()
const isDark = computed(() => theme.global.current.value.dark)
const editorId = `markdown-editor-${useId().replace(/:/g, '')}`
const editorRoot = ref<HTMLElement | null>(null)
let editorObserver: MutationObserver | null = null
const value = computed({
  get: () => props.modelValue,
  set: (nextValue: string) => emit('update:modelValue', nextValue),
})
const editorAriaLabel = computed(() => props.ariaLabel?.trim() || props.placeholder?.trim() || 'Markdown editor')

const editorLanguage = useMarkdownLanguage()

// A link to an image on another site may be deleted there at any time, and readers see it only after a click.
const externalImages = computed(() => findExternalImages(props.modelValue))

const compactToolbars: ToolbarNames[] = ['bold', 'italic', 'quote', 1, '=', 'previewOnly']

const toolbars = computed<ToolbarNames[]>(() => {
  if (props.variant === 'compact') {
    return compactToolbars
  }

  return [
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
    ...(props.allowImages ? ['image' satisfies ToolbarNames] : []),
    1,  // Emoji
    '-',
    '=',
    'previewOnly',
  ] as ToolbarNames[]
})

async function handleUploadImg(files: File[], callback: (urls: string[]) => void) {
  if (!props.allowImages || !props.onImageUpload || files.length === 0) {
    callback([])
    return
  }
  const urls = await Promise.all(files.map((file) => props.onImageUpload!(file)))
  callback(urls)
}

function applyAccessibilityFixes() {
  const root = editorRoot.value
  if (!root) return

  const textbox = root.querySelector<HTMLElement>('[role="textbox"]')
  if (textbox && textbox.getAttribute('aria-label') !== editorAriaLabel.value) {
    textbox.setAttribute('aria-label', editorAriaLabel.value)
  }

  const scroller = root.querySelector<HTMLElement>('.cm-scroller')
  if (scroller && scroller.getAttribute('tabindex') !== '0') {
    scroller.setAttribute('tabindex', '0')
  }
}

function queueAccessibilityFixes() {
  void nextTick(() => {
    applyAccessibilityFixes()
  })
}

onMounted(() => {
  queueAccessibilityFixes()

  if (!editorRoot.value) return

  editorObserver = new MutationObserver(() => {
    applyAccessibilityFixes()
  })

  editorObserver.observe(editorRoot.value, {
    attributes: true,
    childList: true,
    subtree: true,
  })
})

onBeforeUnmount(() => {
  editorObserver?.disconnect()
})

watch(editorAriaLabel, () => {
  queueAccessibilityFixes()
})
</script>

<template>
  <div>
    <div ref="editorRoot" class="rounded-2xl">
      <MdEditor
          :id="editorId"
          v-model="value"
          :auto-focus="autoFocus"
          :disabled="disabled"
          :language="editorLanguage"
          no-echarts
          no-highlight
          no-katex
          no-mermaid
          no-prettier
          :no-upload-img="!allowImages || !onImageUpload"
          :on-upload-img="handleUploadImg"
          :placeholder="placeholder"
          :preview="false"
          :sanitize="sanitizeMarkdownHtml"
          :sanitize-mermaid="sanitizeMermaidSvg"
          :theme="isDark ? 'dark' : 'light'"
          :toolbars="toolbars"
          @on-remount="queueAccessibilityFixes"
      >
        <template #defToolbars>
          <Mark/>
          <Emoji/>
        </template>
      </MdEditor>
    </div>

    <v-alert
        v-if="externalImages.length"
        class="mt-2"
        density="compact"
        role="status"
        type="warning"
        variant="tonal"
    >
      {{ allowImages ? t('common.external.image.warning.label') : t('common.external.image.warning.noUpload') }}
    </v-alert>

    <a
        v-if="variant === 'full'"
        class="mt-1.5 inline-flex items-center gap-1 text-xs text-medium-emphasis underline underline-offset-2 hover:text-primary"
        href="https://www.markdownguide.org/basic-syntax/"
        rel="noopener noreferrer"
        target="_blank"
    >
      {{ t('common.markdownHelp') }}
      <v-icon size="12">mdi:open-in-new</v-icon>
    </a>
  </div>
</template>
