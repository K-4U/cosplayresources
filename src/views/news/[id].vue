<script lang="ts" setup>
import {computed, onMounted, ref} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import type {Schema} from '../../../amplify/data/resource'
import AppBreadcrumbs from '../../components/layout/AppBreadcrumbs.vue'
import CenteredSpinner from '../../components/feedback/CenteredSpinner.vue'
import ConfirmDialog from '../../components/ui/ConfirmDialog.vue'
import MarkdownRenderer from '../../components/ui/MarkdownRenderer.vue'
import {useAuditLog} from '../../composables/useAuditLog'
import {useData} from '../../composables/useData'
import {useAuth} from '../../modules/auth/composables/useAuth'
import {useProfileCache} from '../../composables/useProfileCache'
import CommentSection from '../../modules/comments/components/CommentSection.vue'
import ProfileInfoCard from '../../modules/profile/components/ProfileInfoCard.vue'
import {useToastStore} from '../../stores/toast'

const {t} = useI18n()
const client = useData()
const audit = useAuditLog()
const toast = useToastStore()
const route = useRoute()
const router = useRouter()
const {user, isAdmin} = useAuth()
const newsId = (route.params as { id: string }).id

const newsItem = ref<Schema['NewsItem']['type'] | null>(null)
const newsOwnerId = computed(() => newsItem.value?.owner ?? null)
const {profile: authorProfile} = useProfileCache(newsOwnerId)
const loading = ref(true)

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
    console.error(error)
    toast.error(`${t('news.deleteFailed')}: ${error.message || ''}`)
  }
}

onMounted(fetchData)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <CenteredSpinner v-if="loading" :size="64"/>

    <template v-else-if="newsItem">
      <div class="d-flex align-center flex-wrap ga-4 mb-5">
        <v-btn
            class="text-none"
            prepend-icon="mdi:arrow-left"
            rounded="xl"
            to="/news"
            variant="tonal"
        >
          {{ t('news.backToNews') }}
        </v-btn>
        <v-spacer/>
        <ConfirmDialog v-if="isAdmin" :message="t('news.deleteConfirm')" @confirm="deleteNewsItem">
          <template #activator="{props: dialogProps}">
            <v-btn
                class="text-none"
                color="error"
                prepend-icon="mdi:delete"
                rounded="xl"
                v-bind="dialogProps"
                variant="text"
            >
              {{ t('common.delete') }}
            </v-btn>
          </template>
        </ConfirmDialog>
      </div>

      <v-row class="mb-6">
        <!-- Article card: title + date + content -->
        <v-col cols="12" md="9">
          <v-card class="glass-card h-100" elevation="0">
            <v-card-text class="pa-6 pa-md-8">
              <h1 class="text-h4 font-weight-black text-break mb-2">{{ newsItem.title }}</h1>
              <div class="d-flex align-center ga-3 text-caption text-medium-emphasis mb-6 flex-wrap">
                <div class="d-flex align-center ga-1">
                  <v-icon size="16">mdi:calendar-outline</v-icon>
                  <span>{{ formatDate(newsItem.createdAt) }}</span>
                </div>
              </div>
              <div v-if="newsItem.summary" class="text-subtitle-1 text-medium-emphasis mb-6">
                {{ newsItem.summary }}
              </div>
              <MarkdownRenderer :content="newsItem.content ?? ''" class="text-body-1"/>
            </v-card-text>
          </v-card>
        </v-col>

        <!-- Author sidebar (right) -->
        <v-col cols="12" md="3">
          <ProfileInfoCard v-if="authorProfile" :profile="authorProfile"/>
          <v-card v-else class="glass-card" elevation="0">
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

    <v-alert v-else type="error" variant="tonal">{{ t('news.notFound') }}</v-alert>
  </v-container>
</template>
