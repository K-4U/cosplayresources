<script lang="ts" setup>
definePage({meta: {action: 'admin', subject: 'News'}})
import {onMounted, ref} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import {useAuditLog} from '@/composables/useAuditLog'
import {useData} from '@/composables/useData'
import {useAuth} from '@/modules/users/composables/useAuth'
import NewsForm from '@/modules/news/components/NewsForm.vue'
import {useToastStore} from '@/stores/toast'
import {captureHandledError} from '@/plugins/sentry'

const {t} = useI18n()
const client = useData()
const audit = useAuditLog()
const toast = useToastStore()
const route = useRoute()
const router = useRouter()
const {user} = useAuth()
const newsId = (route.params as { id: string }).id

const newsItem = ref<Schema['NewsItem']['type'] | null>(null)
const loading = ref(true)
const saving = ref(false)

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('admin.news.breadcrumb'), to: '/admin/news'},
  {title: t('news.editBreadcrumb'), disabled: true},
]

async function loadNewsItem() {
  loading.value = true
  try {
    const {data} = await client.models.NewsItem.get({id: newsId}, {authMode: 'userPool'})
    newsItem.value = data
  } catch (error) {
    captureHandledError(error, { context: 'NewsAdmin.load' })
    console.error('Failed to load news item:', error)
    newsItem.value = null
  } finally {
    loading.value = false
  }
}

async function saveNews(payload: { title: string; summary: string; content: string; published: boolean }) {
  if (!newsItem.value) return

  saving.value = true
  try {
    const {data} = await client.models.NewsItem.update({
      id: newsItem.value.id,
      title: payload.title,
      summary: payload.summary || undefined,
      content: payload.content,
      published: payload.published,
      owner: newsItem.value.owner ?? user.value?.userId,
    }, {authMode: 'userPool'})

    if (data) {
      newsItem.value = data
      await audit.log({
        entityType: 'NewsItem',
        entityId: data.id,
        entityLabel: data.title,
        action: 'update',
        newValue: JSON.stringify({title: data.title, published: data.published}),
      })
    }

    toast.success(t('news.saveSuccess'))
    router.push('/admin/news')
  } catch (error: any) {
    captureHandledError(error, { context: 'NewsAdmin.save' })
    console.error(error)
    toast.error(`${t('news.saveFailed')}: ${error.message || ''}`)
  } finally {
    saving.value = false
  }
}

onMounted(loadNewsItem)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div v-if="loading" class="d-flex align-center justify-center" style="min-height: 240px;">
      <v-progress-circular :size="48" color="primary" indeterminate/>
    </div>

    <v-row v-else-if="newsItem" justify="center">
      <v-col cols="12" lg="8" md="10">
        <v-card class="tactile-card" elevation="0">
          <v-card-title class="text-headline-medium pa-6 pb-2">{{ t('news.editBreadcrumb') }}</v-card-title>
          <v-card-text class="pa-6 pt-4">
            <NewsForm
                :initial-content="newsItem.content ?? ''"
                :initial-published="newsItem.published ?? false"
                :initial-summary="newsItem.summary ?? ''"
                :initial-title="newsItem.title"
                :loading="saving"
                @cancel="router.push('/admin/news')"
                @submit="saveNews"
            />
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <v-alert v-else type="error" variant="tonal">{{ t('news.notFound') }}</v-alert>
  </v-container>
</template>
