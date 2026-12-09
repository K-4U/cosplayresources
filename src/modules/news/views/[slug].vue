<script lang="ts" setup>
definePage({meta: {titleKey: 'pageTitles.newsItem', action: 'read', subject: 'News'}})
import {subject} from '@casl/ability'
import {computed, onMounted, ref, watch} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import type {Schema} from '@amplify/data/resource'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import NotFoundPage from '@/components/ui/NotFoundPage.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import MarkdownRenderer from '@/components/ui/MarkdownRenderer.vue'
import {useBackNavigation} from '@/composables/useBackNavigation'
import {useData} from '@/composables/useData'
import {useRecordItemView} from '@/modules/metrics/composables/useRecordItemView'
import {useSeenNews} from '@/modules/news/composables/useSeenNews'
import {isPublished} from '@/drafts/published'
import DraftBanner from '@/drafts/components/DraftBanner.vue'
import {useDraftDeps} from '@/drafts/useDraftDeps'
import {findBySlugParam, newsPath, showCanonicalSlug} from '@/utils/slugRoute'
import {useAuth} from '@/modules/users/composables/useAuth'
import {formatDate} from '@/utils/dateFormat'
import {applyDraftPreview, DRAFT_PREVIEW_QUERY, loadDraftPreview} from '@/drafts/loadDraftPreview'
import {NEWS_DRAFT_TYPE} from '@/modules/news/drafts/newsDraftType'
import {useProfileCache} from '@/composables/useProfileCache'
import {captureHandledError} from '@/plugins/sentry'
import CommentSection from '@/modules/comments/components/CommentSection.vue'
import ContributorCard from '@/modules/users/components/ContributorCard.vue'
import {useToastStore} from '@/stores/toast'
import {usePageActions} from '@/composables/usePageActions'
import {usePageTitle} from '@/composables/usePageTitle'
import {useActionConfirm} from '@/composables/useActionConfirm'

const {t} = useI18n()
const {can} = useAbility<AppAbility>()
const client = useData()
const recordItemView = useRecordItemView()
const {markSeen} = useSeenNews()
let viewRecorded = false
const draftDeps = useDraftDeps()
const {checkStatus} = useAuth()
const toast = useToastStore()
const route = useRoute()
const router = useRouter()
const {goBack, fromSearch, backLabelKey} = useBackNavigation('/news', 'news.backToNews')
const slugParam = (route.params as { slug: string }).slug

const newsItem = ref<Schema['NewsItem']['type'] | null>(null)
const newsId = computed(() => newsItem.value?.id ?? slugParam)
usePageTitle(() => newsItem.value?.title)
const newsOwnerId = computed(() => newsItem.value?.owner ?? null)
const {profile: authorProfile} = useProfileCache(newsOwnerId)
const loading = ref(true)
const newsSubject = (value: NonNullable<typeof newsItem.value>) => subject('News', value) as any

const breadcrumbs = ref([
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('news.breadcrumb'), to: '/news'},
  {title: '...', disabled: true},
])


async function fetchData() {
  loading.value = true
  try {
    // Permissions must be known before anything below asks "may this person edit?" (the draft banner and preview do).
    await checkStatus({background: true})
    newsItem.value = await findBySlugParam<Schema['NewsItem']['type']>(client, 'NewsItem', slugParam)
    if (newsItem.value) showCanonicalSlug(route, newsItem.value)

    // `?draft=1`: editors see the item as it will be once the draft is published (or a never-published draft at all).
    if (DRAFT_PREVIEW_QUERY in route.query) {
      const preview = await loadDraftPreview(client, NEWS_DRAFT_TYPE, newsId.value)
      if (preview && can('update', subject('News', {owner: newsItem.value?.owner ?? preview.owner}) as any)) {
        newsItem.value = applyDraftPreview(newsItem.value, newsId.value, preview)
      }
    }

    // An item that is not published is only for those who may edit it; everyone else gets the not-found page.
    if (newsItem.value && !isPublished(newsItem.value) && !can('update', newsSubject(newsItem.value))) {
      newsItem.value = null
      return
    }

    if (newsItem.value && !viewRecorded && !(DRAFT_PREVIEW_QUERY in route.query)) {
      viewRecorded = true
      recordItemView('NewsItem', newsItem.value.id)
      markSeen(newsItem.value.id)
    }

    if (newsItem.value?.title) {
      breadcrumbs.value[2].title = newsItem.value.title
    }
  } catch (error) {
    captureHandledError(error, { context: 'NewsView.load' })
    console.error('Failed to load news item:', error)
  } finally {
    loading.value = false
  }
}

async function deleteNewsItem() {
  if (!newsItem.value) return

  try {
    // Through the entity, so a leftover draft goes with the item.
    const entity = await NEWS_DRAFT_TYPE.createEntity(draftDeps)
    if (await entity.load(newsId.value) === 'ready') await entity.remove()
    toast.success(t('news.delete.success'))
    router.push('/news')
  } catch (error: any) {
    captureHandledError(error, { context: 'NewsView.delete' })
    console.error(error)
    toast.error(`${t('news.delete.failed')}: ${error.message || ''}`)
  }
}

// What the buttons on this page do, as actions: Edit (the admin editor), Delete (after a confirm) and Back.
const confirmAction = useActionConfirm()
const canChange = (ability: 'update' | 'delete') => !!newsItem.value && can(ability, newsSubject(newsItem.value))
usePageActions(() => [
  {id: 'item.edit', labelKey: 'common.edit', icon: 'mdi:pencil', key: 'e', permitted: () => canChange('update'), run: () => router.push(`/admin${newsPath(newsItem.value!)}`)},
  {
    id: 'item.delete',
    labelKey: 'common.delete',
    icon: 'mdi:delete',
    permitted: () => canChange('delete'),
    run: () => confirmAction.ask({message: t('news.delete.confirm'), confirmLabel: t('common.delete'), onConfirm: deleteNewsItem}),
  },
  {id: 'item.back', labelKey: backLabelKey, icon: 'mdi:arrow-left', permitted: () => !!newsItem.value, run: () => (fromSearch.value ? goBack() : router.push('/news'))},
])

onMounted(fetchData)
watch(() => route.query[DRAFT_PREVIEW_QUERY], fetchData)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div v-if="loading" class="flex items-center justify-center" style="min-height: 240px;">
      <v-progress-circular :size="64" color="primary" indeterminate/>
    </div>

    <template v-else-if="newsItem">
      <!-- Editors only: this page shows the published version while a newer draft exists. -->
      <DraftBanner :entity-id="newsItem.id" :owner="newsItem.owner" :published="newsItem.published !== false" :type="NEWS_DRAFT_TYPE"/>

      <div class="flex items-center gap-2 mb-4">
        <v-btn v-if="fromSearch" prepend-icon="mdi:arrow-left" @click="goBack">
          {{ t('search.backToResults') }}
        </v-btn>
        <v-btn v-else prepend-icon="mdi:arrow-left" to="/news">
          {{ t('news.backToNews') }}
        </v-btn>
      </div>

      <v-row class="mb-6">
        <!-- Article card: title + date + content -->
        <v-col cols="12" md="9">
          <v-card class="h-full">
            <v-card-item class="px-6 pt-4 pb-0">
              <v-card-title class="text-[28px] leading-9 font-heading font-black break-words px-0 py-0 text-wrap">{{
                  newsItem.title
                }}
              </v-card-title>
              <v-card-subtitle class="px-0 py-0 mt-1 opacity-100">
                <div class="flex items-center gap-1">
                  <v-icon size="13">mdi:calendar-outline</v-icon>
                  <span>{{ formatDate(newsItem.createdAt) }}</span>
                </div>
              </v-card-subtitle>
              <template v-if="can('delete', newsSubject(newsItem))" #append>
                <ConfirmDialog :message="t('news.delete.confirm')" @confirm="deleteNewsItem">
                  <template #activator="{props: dialogProps}">
                    <v-btn variant="text" color="error" icon="mdi:delete" size="small" v-bind="dialogProps"/>
                  </template>
                </ConfirmDialog>
              </template>
            </v-card-item>
            <v-card-text class="px-6 pt-4 pb-8">
              <div v-if="newsItem.summary" class="text-base text-medium-emphasis mb-6">
                {{ newsItem.summary }}
              </div>
              <MarkdownRenderer :content="newsItem.content ?? ''" class="text-base"/>
            </v-card-text>
          </v-card>
        </v-col>

        <!-- Author sidebar (right) -->
        <v-col cols="12" md="3">
          <ContributorCard v-if="authorProfile" :profile="authorProfile"/>
          <v-card v-else class="">
            <v-card-text class="p-6 flex flex-col items-center gap-3">
              <v-skeleton-loader height="96" type="avatar" width="96"/>
              <v-skeleton-loader type="text" width="120"/>
              <v-skeleton-loader type="text" width="80"/>
            </v-card-text>
          </v-card>
        </v-col>
      </v-row>

      <!-- Comments — full width -->
      <CommentSection
          :parent-id="newsId"
          :parent-owner="newsItem.owner ?? undefined"
          parent-field="newsItemId"
      />
    </template>

    <NotFoundPage v-else/>
  </v-container>
</template>
