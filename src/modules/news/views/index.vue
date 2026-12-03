<script lang="ts" setup>
definePage({meta: {action: 'read', subject: 'News'}})
import {computed, onMounted, ref} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {useAbility} from '@casl/vue'
import {usePageActions} from '@/composables/usePageActions'
import type {Schema} from '@amplify/data/resource'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import PageTitle from '@/components/layout/PageTitle.vue'
import {useData} from '@/composables/useData'
import {useResourceList} from '@/composables/useResourceList'
import {captureHandledError} from '@/plugins/sentry'
import NewsListItem from '@/modules/news/components/NewsListItem.vue'
import BottomSheetSelect from '@/components/ui/BottomSheetSelect.vue'

type NewsSortKey = 'newest' | 'oldest'

const {t} = useI18n()
const client = useData()
const router = useRouter()
const {can} = useAbility()

// Writing news lives in the admin, so only those who may open it are offered it; the list itself has no button for it.
usePageActions(() => [
  {id: 'list.add', labelKey: 'news.addTitle', icon: 'mdi:plus', permitted: () => can('admin', 'News'), run: () => router.push('/admin/news/add')},
])

const commentCounts = ref<Record<string, number>>({})
const sortBy = ref<NewsSortKey>('newest')

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('news.breadcrumb'), disabled: true},
]

const sortOptions = computed(() => [
  {title: t('news.sortNewest'), value: 'newest'},
  {title: t('news.sortOldest'), value: 'oldest'},
])

const {
  items,
  initialLoading,
  loadError,
  hasLoadedOnce,
  listKey,
  loadMore,
} = useResourceList<Schema['NewsItem']['type']>({
  filterPayload: computed(() => ({sortBy: sortBy.value})),
  pageSize: 24,
  fetchPage: async ({limit, nextToken}) => {
    const result: { data?: Schema['NewsItem']['type'][]; nextToken?: string | null } = await (client.models.NewsItem as any).list({
      limit,
      nextToken: nextToken ?? undefined,
      filter: {published: {eq: true}},
      sortDirection: sortBy.value === 'oldest' ? 'ASC' : 'DESC',
    })

    return {
      data: (result.data ?? []) as Schema['NewsItem']['type'][],
      nextToken: result.nextToken ?? null,
    }
  },
})

const displayedItems = computed(() => [...items.value].sort((left, right) => {
  const leftDate = new Date(left.createdAt).getTime()
  const rightDate = new Date(right.createdAt).getTime()
  return sortBy.value === 'oldest' ? leftDate - rightDate : rightDate - leftDate
}))

async function loadCommentCounts() {
  try {
    const counts: Record<string, number> = {}
    let nextToken: string | null | undefined = undefined

    do {
      const result: { data?: Schema['Comment']['type'][]; nextToken?: string | null } = await (client.models.Comment as any).list({
        limit: 200,
        nextToken,
      })

      for (const comment of result.data ?? []) {
        if (comment.newsItemId && !comment.deleted) {
          counts[comment.newsItemId] = (counts[comment.newsItemId] ?? 0) + 1
        }
      }

      nextToken = result.nextToken
    } while (nextToken)

    commentCounts.value = counts
  } catch (error) {
    captureHandledError(error, { context: 'NewsIndex.loadCommentCounts' })
    console.error('Failed to load news comment counts:', error)
  }
}

onMounted(() => {
  void loadCommentCounts()
})
</script>

<template>
  <v-container class="py-4">
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div class="flex items-center mb-6 flex-wrap gap-3">
      <PageTitle :title="t('news.title')"/>
      <v-spacer/>
      <BottomSheetSelect
          v-model="sortBy"
          :items="sortOptions"
          :label="t('news.sortBy')"
          density="compact"
          hide-details
          rounded="lg"
          style="min-width: 180px"
          variant="outlined"
      />
    </div>

    <template v-if="initialLoading">
      <div class="flex flex-col gap-4">
        <v-skeleton-loader v-for="index in 4" :key="`news-skeleton-${index}`" type="list-item-two-line"/>
      </div>
    </template>

    <v-alert v-else-if="loadError && displayedItems.length === 0" type="error" variant="tonal">
      {{ t('news.loadFailed') }}
    </v-alert>

    <v-empty-state
      v-else-if="hasLoadedOnce && displayedItems.length === 0"
      :title="t('news.noNews')"
      icon="mdi:newspaper-variant-outline"
    />

    <v-infinite-scroll v-else :key="listKey" :items="displayedItems" :onLoad="loadMore" empty-text="">
      <template #default>
        <div class="flex flex-col gap-4">
          <NewsListItem
              v-for="item in displayedItems"
              :key="item.id"
              :comment-count="commentCounts[item.id] ?? 0"
              :item="item"
          />
        </div>
      </template>

      <template #loading>
        <div class="flex flex-col gap-4">
          <v-skeleton-loader v-for="index in 3" :key="`news-loading-${index}`" type="list-item-two-line"/>
        </div>
      </template>

      <template #error>
        <v-alert class="mt-4" type="error" variant="tonal">
          {{ t('news.loadFailed') }}
        </v-alert>
      </template>
    </v-infinite-scroll>
  </v-container>
</template>
