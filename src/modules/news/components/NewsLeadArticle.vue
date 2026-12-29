<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import MarkdownRenderer from '@/components/ui/MarkdownRenderer.vue'
import RelativeDate from '@/components/ui/RelativeDate.vue'
import WashiTape from '@/components/ui/WashiTape.vue'
import NewsByline from '@/modules/news/components/NewsByline.vue'
import NewsCommentsLink from '@/modules/news/components/NewsCommentsLink.vue'
import {formatDate} from '@/utils/dateFormat'
import {newsPath} from '@/utils/slugRoute'

/** The newest news item, complete: it is read right on the list page. */
defineProps<{
  item: Schema['NewsItem']['type']
  commentCount?: number
  isNew?: boolean
}>()

const {t} = useI18n()
</script>

<template>
  <div class="relative">
    <WashiTape :seed="item.id"/>
    <v-card tag="article" variant="flat">
      <div class="grid gap-x-8 gap-y-5 p-6 md:grid-cols-[10rem_minmax(0,1fr)] md:p-8">
        <div class="flex flex-wrap items-center gap-x-4 gap-y-3 md:flex-col md:items-start">
          <div class="flex flex-col">
            <span class="font-semibold first-letter:uppercase"><RelativeDate :date="item.createdAt"/></span>
            <span class="text-sm text-medium-emphasis">{{ formatDate(item.createdAt) }}</span>
          </div>
          <NewsByline :item="item"/>
          <v-chip v-if="isNew" color="success" density="comfortable" size="small" variant="flat">{{ t('home.latest.news.new') }}</v-chip>
        </div>

        <div class="min-w-0 max-w-[70ch]">
          <h2 class="m-0 text-3xl font-heading font-bold text-balance break-words md:text-4xl">
            <router-link
                :to="newsPath(item)"
                class="text-on-surface no-underline hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
            >{{ item.title }}</router-link>
          </h2>
          <p v-if="item.summary" class="mt-3 mb-0 text-lg text-medium-emphasis">{{ item.summary }}</p>
          <MarkdownRenderer :content="item.content ?? ''" :heading-offset="1" class="mt-5 text-base"/>
          <div class="mt-6">
            <NewsCommentsLink :comment-count="commentCount" :item="item"/>
          </div>
        </div>
      </div>
    </v-card>
  </div>
</template>
