<script lang="ts" setup>
definePage({meta: {titleKey: 'news.title', action: 'read', subject: 'News'}})
import {computed, onMounted, ref, shallowRef} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {useAbility} from '@casl/vue'
import {usePageActions} from '@/composables/usePageActions'
import type {Schema} from '@amplify/data/resource'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import PageTitle from '@/components/layout/PageTitle.vue'
import {useData} from '@/composables/useData'
import {PUBLISHED_FILTER} from '@/drafts/published'
import {countComments} from '@/modules/comments/commentCounts'
import {captureHandledError} from '@/plugins/sentry'
import NewsArchive from '@/modules/news/components/NewsArchive.vue'
import NewsLeadArticle from '@/modules/news/components/NewsLeadArticle.vue'
import {useNewsRead} from '@/modules/news/composables/useNewsRead'
import {useSeenNews} from '@/modules/news/composables/useSeenNews'
import {listAll} from '@/utils/listAll'

const {t} = useI18n()
const client = useData()
const router = useRouter()
const {can} = useAbility()
const {isNew} = useSeenNews()
const markRead = useNewsRead()

// Writing news lives in the admin, so only those who may open it are offered it; the list itself has no button for it.
usePageActions(() => [
  {id: 'list.add', labelKey: 'news.add.title', icon: 'mdi:plus', permitted: () => can('admin', 'News'), run: () => router.push('/admin/news/add')},
])

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('news.breadcrumb'), disabled: true},
]

const items = shallowRef<Schema['NewsItem']['type'][]>([])
const loading = ref(true)
const loadError = ref(false)
/** Undefined until every count is known, so a card never claims "no comments" too early. */
const commentCounts = ref<Record<string, number>>()
/** Fixed when the news arrives: reading an item here must not make its badge vanish under the reader's eyes. */
const newIds = shallowRef<ReadonlySet<string>>(new Set())

const lead = computed(() => items.value[0])
const older = computed(() => items.value.slice(1))

async function loadNews() {
  loading.value = true
  loadError.value = false
  try {
    // Every page is read: the backend does not return rows by date.
    const {items: all, errors} = await listAll<Schema['NewsItem']['type']>(
      nextToken => client.models.NewsItem.list({filter: PUBLISHED_FILTER, nextToken}),
    )
    loadError.value = errors.length > 0
    items.value = all.sort((left, right) => (right.createdAt ?? '').localeCompare(left.createdAt ?? ''))
    newIds.value = new Set(items.value.filter(isNew).map(item => item.id))
    // The newest item is on the page in full, so showing it is reading it.
    if (lead.value) markRead(lead.value.id)
  } catch (error) {
    captureHandledError(error, {context: 'NewsIndex.load'})
    loadError.value = true
  } finally {
    loading.value = false
  }
}

async function loadCommentCounts() {
  try {
    commentCounts.value = await countComments(
      nextToken => client.models.Comment.list({limit: 200, nextToken, authMode: 'apiKey'}), 'newsItemId',
    )
  } catch (error) {
    captureHandledError(error, { context: 'NewsIndex.loadCommentCounts' })
    console.error('Failed to load news comment counts:', error)
  }
}

onMounted(() => {
  void loadNews()
  void loadCommentCounts()
})
</script>

<template>
  <v-container class="py-4">
    <AppBreadcrumbs :items="breadcrumbs"/>

    <header class="mb-8 border-b border-line pb-5">
      <PageTitle :title="t('news.title')"/>
      <p class="mt-1.5 mb-0 max-w-[650px] text-sm text-medium-emphasis">{{ t('news.subtitle') }}</p>
    </header>

    <v-skeleton-loader v-if="loading" type="article, paragraph"/>

    <template v-else>
      <v-alert v-if="loadError" class="mb-8" type="error" variant="tonal">
        {{ t('news.loadFailed') }}
        <template #append>
          <v-btn size="small" @click="loadNews">{{ t('news.retry') }}</v-btn>
        </template>
      </v-alert>

      <v-empty-state v-else-if="!lead" :title="t('news.noNews')" icon="mdi:newspaper-variant-outline"/>

      <div v-if="lead" class="flex flex-col gap-10">
        <NewsLeadArticle
            :comment-count="commentCounts && (commentCounts[lead.id] ?? 0)"
            :is-new="newIds.has(lead.id)"
            :item="lead"
        />
        <NewsArchive
            v-if="older.length"
            :comment-counts="commentCounts"
            :items="older"
            :new-ids="newIds"
            @open="markRead"
        />
      </div>
    </template>
  </v-container>
</template>
