<script lang="ts" setup>
definePage({meta: {action: 'read', subject: 'News'}})
import {subject} from '@casl/ability'
import {computed, onMounted, ref} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import type {Schema} from '@amplify/data/resource'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import NotFoundPage from '@/components/ui/NotFoundPage.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import MarkdownRenderer from '@/components/ui/MarkdownRenderer.vue'
import {useAuditLog} from '@/composables/useAuditLog'
import {useData} from '@/composables/useData'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useProfileCache} from '@/composables/useProfileCache'
import {captureHandledError} from '@/plugins/sentry'
import CommentSection from '@/modules/comments/components/CommentSection.vue'
import ProfileInfoCard from '@/modules/users/components/ProfileInfoCard.vue'
import {useToastStore} from '@/stores/toast'

const {t} = useI18n()
const {can} = useAbility<AppAbility>()
const client = useData()
const audit = useAuditLog()
const toast = useToastStore()
const route = useRoute()
const router = useRouter()
const {user} = useAuth()
const newsId = (route.params as { id: string }).id

const newsItem = ref<Schema['NewsItem']['type'] | null>(null)
const newsOwnerId = computed(() => newsItem.value?.owner ?? null)
const {profile: authorProfile} = useProfileCache(newsOwnerId)
const loading = ref(true)
const newsSubject = (value: NonNullable<typeof newsItem.value>) => subject('News', value) as any

const breadcrumbs = ref([
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('news.breadcrumb'), to: '/news'},
  {title: '...', disabled: true},
])

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value))
}

async function fetchData() {
  loading.value = true
  try {
    const {data} = await client.models.NewsItem.get({id: newsId})
    newsItem.value = data

    if (data?.title) {
      breadcrumbs.value[2].title = data.title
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
    await client.models.NewsItem.delete({id: newsId}, {authMode: 'userPool'})
    await audit.log({
      entityType: 'NewsItem',
      entityId: newsId,
      entityLabel: newsItem.value.title,
      action: 'delete',
      oldValue: JSON.stringify({title: newsItem.value.title}),
    })
    toast.success(t('news.deleteSuccess'))
    router.push('/news')
  } catch (error: any) {
    captureHandledError(error, { context: 'NewsView.delete' })
    console.error(error)
    toast.error(`${t('news.deleteFailed')}: ${error.message || ''}`)
  }
}

onMounted(fetchData)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div v-if="loading" class="d-flex align-center justify-center" style="min-height: 240px;">
      <v-progress-circular :size="64" color="primary" indeterminate/>
    </div>

    <template v-else-if="newsItem">
      <div class="d-flex align-center ga-2 mb-4">
        <v-btn

            prepend-icon="mdi:arrow-left"
            to="/news"
            variant="tonal"
        >
          {{ t('news.backToNews') }}
        </v-btn>
      </div>

      <v-row class="mb-6">
        <!-- Article card: title + date + content -->
        <v-col cols="12" md="9">
          <v-card class="tactile-card h-100" elevation="0">
            <v-card-item class="px-6 pt-4 pb-0">
              <v-card-title class="text-headline-medium font-weight-black text-break px-0 py-0 text-wrap">{{
                  newsItem.title
                }}
              </v-card-title>
              <v-card-subtitle class="px-0 py-0 mt-1 opacity-100">
                <div class="d-flex align-center ga-1">
                  <v-icon size="13">mdi:calendar-outline</v-icon>
                  <span>{{ formatDate(newsItem.createdAt) }}</span>
                </div>
              </v-card-subtitle>
              <template v-if="can('delete', newsSubject(newsItem))" #append>
                <ConfirmDialog :message="t('news.deleteConfirm')" @confirm="deleteNewsItem">
                  <template #activator="{props: dialogProps}">
                    <v-btn color="error" icon="mdi:delete" size="small" v-bind="dialogProps" variant="text"/>
                  </template>
                </ConfirmDialog>
              </template>
            </v-card-item>
            <v-card-text class="px-6 pt-4 pb-8">
              <div v-if="newsItem.summary" class="text-title-medium text-medium-emphasis mb-6">
                {{ newsItem.summary }}
              </div>
              <MarkdownRenderer :content="newsItem.content ?? ''" class="text-body-large"/>
            </v-card-text>
          </v-card>
        </v-col>

        <!-- Author sidebar (right) -->
        <v-col cols="12" md="3">
          <ProfileInfoCard v-if="authorProfile" :profile="authorProfile"/>
          <v-card v-else class="tactile-card" elevation="0">
            <v-card-text class="pa-6 d-flex flex-column align-center ga-3">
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
          :parent-label="newsItem?.title ?? undefined"
          enable-audit
          parent-field="newsItemId"
      />
    </template>

    <NotFoundPage v-else/>
  </v-container>
</template>
