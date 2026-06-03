<script lang="ts" setup>
definePage({meta: {action: 'read', subject: 'News'}})
import {computed, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '../../../../amplify/data/resource'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import {useData} from '@/composables/useData'
import NewsListItem from '@/modules/news/components/NewsListItem.vue'

const {t} = useI18n()
const client = useData()

const items = ref<Schema['NewsItem']['type'][]>([])
const commentCounts = ref<Record<string, number>>({})
const loading = ref(true)

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('news.breadcrumb'), disabled: true},
]

const sortedItems = computed(() => [...items.value].sort((a, b) =>
    new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
))

async function loadNews() {
  loading.value = true
  try {
    const [{data: newsData}, {data: commentData}] = await Promise.all([
      client.models.NewsItem.list({limit: 1000, filter: {published: {eq: true}}}),
      client.models.Comment.list(),
    ])
    items.value = newsData
    const counts: Record<string, number> = {}
    for (const c of commentData) {
      if (c.newsItemId) counts[c.newsItemId] = (counts[c.newsItemId] ?? 0) + 1
    }
    commentCounts.value = counts
  } catch (error) {
    console.error('Failed to load news:', error)
  } finally {
    loading.value = false
  }
}

onMounted(loadNews)
</script>

<template>
  <v-container class="py-4" fluid>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <h1 class="text-h3 font-weight-black mb-6">{{ t('news.title') }}</h1>

    <div v-if="loading" class="d-flex align-center justify-center" style="min-height: 240px;">
      <v-progress-circular :size="48" color="primary" indeterminate/>
    </div>

    <template v-else-if="sortedItems.length > 0">
      <div class="d-flex flex-column ga-4">
        <NewsListItem
            v-for="item in sortedItems"
            :key="item.id"
            :comment-count="commentCounts[item.id] ?? 0"
            :item="item"
        />
      </div>
    </template>

    <v-empty-state
        v-else
        :title="t('news.noNews')"
        icon="mdi:newspaper-variant-outline"
    />
  </v-container>
</template>
