<script lang="ts" setup>
definePage({meta: {titleKey: 'pageTitles.admin.news.edit', action: 'admin', subject: 'News'}})
import {onMounted, ref} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import DraftLeaveDialog from '@/drafts/components/DraftLeaveDialog.vue'
import DraftNotice from '@/drafts/components/DraftNotice.vue'
import {useDraftPageActions} from '@/drafts/useDraftPageActions'
import NewsForm from '@/modules/news/components/NewsForm.vue'
import {useNewsForm} from '@/modules/news/composables/useNewsForm'
import {useData} from '@/composables/useData'
import {findBySlugParam, newsPath, showCanonicalSlug} from '@/utils/slugRoute'
import {captureHandledError} from '@/plugins/sentry'

const {t} = useI18n()
const route = useRoute()
const router = useRouter()
const client = useData()
const slugParam = (route.params as { slug: string }).slug
const viewPath = ref(`/news/${encodeURIComponent(slugParam)}`)

const {session, title, summary, content, validationError, open, publish, saveDraft, unpublish, discardChanges, handleImageUpload} = useNewsForm()

const loading = ref(true)
const found = ref(false)

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('admin.news.breadcrumb'), to: '/admin/news'},
  {title: t('news.editBreadcrumb'), disabled: true},
]

const toList = () => router.push('/admin/news')

const {requestPublish, canPublish, publishing} = useDraftPageActions({
  session,
  saveDraft: () => saveDraft(),
  publish: () => publish(toList),
  unpublish,
  discard: discardChanges,
  back: toList,
  available: () => found.value,
})

onMounted(async () => {
  loading.value = true
  try {
    // The draft, when there is one, opens by default: editing never starts from a stale published version.
    const item = await findBySlugParam<{ id: string; slug?: string | null }>(client, 'NewsItem', slugParam)
    if (item) {
      viewPath.value = newsPath(item)
      showCanonicalSlug(route, item)
    }
    found.value = await open(item?.id ?? slugParam) === 'ready'
  } catch (error) {
    captureHandledError(error, {context: 'NewsAdmin.load'})
    console.error('Failed to load news item:', error)
    found.value = false
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div v-if="loading" class="flex items-center justify-center" style="min-height: 240px;">
      <v-progress-circular :size="48" color="primary" indeterminate/>
    </div>

    <v-row v-else-if="found" justify="center">
      <v-col cols="12" lg="8" md="10">
        <DraftNotice :session="session" :view-path="viewPath" @discard="discardChanges"/>

        <v-card class="">
          <v-card-title class="text-[28px] leading-9 font-heading p-6 pb-2">{{ t('news.editBreadcrumb') }}</v-card-title>
          <v-card-text class="p-6 pt-4">
            <NewsForm
                v-model:content="content"
                v-model:summary="summary"
                v-model:title="title"
                :loading="publishing"
                :can-publish="canPublish"
                :on-image-upload="handleImageUpload"
                :session="session"
                :validation-error="validationError"
                @cancel="toList"
                @discard="discardChanges"
                @publish="requestPublish"
                @save-draft="saveDraft"
                @unpublish="unpublish"
            />
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <v-alert v-else type="error" variant="tonal">{{ t('news.notFound') }}</v-alert>

    <DraftLeaveDialog :session="session"/>
  </v-container>
</template>
