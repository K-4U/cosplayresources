<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import {useLatestItems} from '@/composables/useLatestItems'
import {PUBLISHED_FILTER} from '@/drafts/published'
import {formatDate} from '@/utils/dateFormat'
import {newsPath} from '@/utils/slugRoute'
import {useSeenNews} from '@/modules/news/composables/useSeenNews'

/** Older news makes the site look abandoned, so the home page leaves it out. */
const MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000

const {t} = useI18n()
const client = useData()
const {items} = useLatestItems<Schema['NewsItem']['type']>({
  subject: 'News',
  fetchPage: nextToken => client.models.NewsItem.list({filter: PUBLISHED_FILTER, nextToken}),
  count: 1,
  keep: item => Date.now() - new Date(item.createdAt).getTime() < MAX_AGE_MS,
})
const latest = computed(() => items.value[0])
const {isNew} = useSeenNews()
</script>

<template>
  <!-- A strip that lies over the top of its (relative) parent, so news that arrives late does not push the page down. -->
  <section v-if="latest" :aria-label="t('home.latest.news.title')" class="absolute inset-x-0 top-0 border-b border-line bg-surface">
    <v-container class="flex items-center gap-4 py-0!">
      <router-link
          :to="newsPath(latest)"
          class="flex min-h-12 min-w-0 grow items-center gap-3 text-on-surface no-underline hover:underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
      >
        <v-icon aria-hidden="true" class="shrink-0" color="primary" size="20">mdi:newspaper-variant-outline</v-icon>
        <span class="shrink-0 text-sm text-medium-emphasis max-md:sr-only">{{ t('home.latest.news.title') }}</span>
        <span class="min-w-0 truncate font-semibold">{{ latest.title }}</span>
        <v-chip v-if="isNew(latest)" class="shrink-0" color="success" density="comfortable" size="small" variant="flat">{{ t('home.latest.news.new') }}</v-chip>
        <time :datetime="latest.createdAt" class="shrink-0 text-sm text-medium-emphasis max-md:hidden">{{ formatDate(latest.createdAt) }}</time>
        <v-icon aria-hidden="true" class="ml-auto shrink-0 md:hidden!" color="primary" size="18">mdi:arrow-right</v-icon>
      </router-link>
      <router-link
          class="inline-flex min-h-12 shrink-0 items-center gap-1 font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary max-md:hidden"
          to="/news"
      >
        {{ t('home.latest.news.all') }}
        <v-icon aria-hidden="true" size="18">mdi:arrow-right</v-icon>
      </router-link>
    </v-container>
  </section>
</template>
