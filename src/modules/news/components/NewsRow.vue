<script lang="ts" setup>
import {computed, ref, useId} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import MarkdownRenderer from '@/components/ui/MarkdownRenderer.vue'
import {excerptOf} from '@/modules/comments/excerpt'
import NewsAuthor from '@/modules/news/components/NewsAuthor.vue'
import NewsCommentsLink from '@/modules/news/components/NewsCommentsLink.vue'
import {formatDayMonth} from '@/utils/dateFormat'

const EXCERPT_MAX = 160

/** An older news item: one row that opens in place, so reading it takes no page change. */
const props = defineProps<{
  item: Schema['NewsItem']['type']
  commentCount?: number
  isNew?: boolean
}>()

const emit = defineEmits<{
  open: []
}>()

const {t} = useI18n()
const panelId = useId()
const expanded = ref(false)
/** The article is rendered on the first opening and kept after that. */
const opened = ref(false)

const summary = computed(() => props.item.summary?.trim() ?? '')
// Without a summary the row previews the article itself, which would be there twice once the row is open.
const preview = computed(() => summary.value || (expanded.value ? '' : excerptOf(props.item.content, EXCERPT_MAX)))

function toggle() {
  expanded.value = !expanded.value
  if (!expanded.value) return
  opened.value = true
  emit('open')
}
</script>

<template>
  <article>
    <!-- The button's hit area covers the whole row; only the title is its name. -->
    <div class="relative grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 px-6 py-4 md:grid-cols-[minmax(0,1fr)_auto_auto] transition-colors duration-150 hover:bg-on-surface/3">
      <div class="min-w-0 max-md:col-start-1 max-md:row-start-2">
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 class="m-0 text-lg font-heading font-bold break-words">
            <button
                :aria-controls="panelId"
                :aria-expanded="expanded"
                class="cursor-pointer border-0 bg-transparent p-0 text-left [font:inherit] text-inherit after:absolute after:inset-0 focus-visible:outline-none! focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-primary"
                type="button"
                @click="toggle"
            >{{ item.title }}</button>
          </h3>
          <v-chip v-if="isNew" color="success" density="comfortable" size="small" variant="flat">{{ t('home.latest.news.new') }}</v-chip>
        </div>
        <p v-if="preview" class="mt-1 mb-0 max-w-[70ch] text-sm text-medium-emphasis">{{ preview }}</p>
      </div>
      <time :datetime="item.createdAt" class="text-sm text-medium-emphasis max-md:col-start-1 max-md:row-start-1 md:leading-7">{{ formatDayMonth(item.createdAt) }}</time>
      <v-icon :class="expanded ? 'rotate-180' : ''" aria-hidden="true" class="mt-1 max-md:col-start-2 max-md:row-start-2 transition-transform duration-200" color="primary" size="20">mdi:chevron-down</v-icon>
    </div>

    <v-expand-transition>
      <div v-show="expanded" :id="panelId">
        <div v-if="opened" class="grid gap-x-8 gap-y-6 px-6 pt-2 pb-6 md:grid-cols-[minmax(0,1fr)_17rem]">
          <div class="min-w-0 max-w-[70ch]">
            <MarkdownRenderer :content="item.content ?? ''" :heading-offset="2" class="text-base"/>
            <div class="mt-5">
              <NewsCommentsLink :comment-count="commentCount" :item="item"/>
            </div>
          </div>
          <NewsAuthor :item="item" heading-tag="h4"/>
        </div>
      </div>
    </v-expand-transition>
  </article>
</template>
