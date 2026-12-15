<script lang="ts" setup>
import {newsPath} from '@/utils/slugRoute'
import {computed, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import WashiTape from '@/components/ui/WashiTape.vue'
import {Can, useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import {useData} from '@/composables/useData'
import {useSeenNews} from '@/modules/news/composables/useSeenNews'
import type {Schema} from '@amplify/data/resource'
import {formatDate} from '@/utils/dateFormat'
import {useProfileCache} from '@/composables/useProfileCache'
import UserAvatar from '@/modules/users/components/UserAvatar.vue'
import {countComments} from '@/modules/comments/commentCounts'
import {captureHandledError} from '@/plugins/sentry'

const {t} = useI18n()
const {can} = useAbility<AppAbility>()
const client = useData()

const latest = ref<Schema['NewsItem']['type']>()
const loading = ref(true)
const permission = {action: 'read', subject: 'News'} as const
const permitted = computed(() => can(permission.action, permission.subject))
const {isNew} = useSeenNews()
const commentCount = ref(0)
const {profile: authorProfile} = useProfileCache(() => latest.value?.owner ?? null)
const authorName = computed(() => authorProfile.value?.nickname || authorProfile.value?.username || '…')

async function loadCommentCount(id: string) {
  try {
    const counts = await countComments(
      nextToken => client.models.Comment.listCommentByNewsItemId({newsItemId: id}, {limit: 200, nextToken, authMode: 'apiKey'}), 'newsItemId',
    )
    commentCount.value = counts[id] ?? 0
  } catch (error) {
    captureHandledError(error, {context: 'NewsDashboardCard.loadCommentCount'})
  }
}

onMounted(async () => {
  if (!permitted.value) return
  try {
    const res = await client.models.NewsItem.list({filter: {published: {eq: true}}})
    latest.value = [...res.data].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))[0]
    if (latest.value) void loadCommentCount(latest.value.id)
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <Can :I="permission.action" :a="permission.subject">
    <v-col cols="12">
    <div class="group relative mb-4"><WashiTape seed="dash-news"/>
    <v-card>
      <v-card-text class="p-6">
        <template v-if="loading">
          <v-skeleton-loader v-for="i in 2" :key="`ns-${i}`" class="mb-3" type="article"/>
        </template>
        <template v-else>
          <div class="flex items-center gap-2 mb-4">
            <div class="flex items-center gap-2">
              <v-icon color="warning">mdi:newspaper-variant-outline</v-icon>
              <v-card-title class="p-0 text-[22px] leading-7 font-heading font-bold">{{ t('home.dashboard.recent.news') }}</v-card-title>
            </div>
            <router-link to="/news" class="ml-auto inline-flex items-center gap-1 text-sm font-semibold text-warning hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
              {{ t('home.dashboard.allNews') }}
              <v-icon aria-hidden="true" size="16">mdi:arrow-right</v-icon>
            </router-link>
          </div>

          <p v-if="!latest" class="text-sm text-medium-emphasis italic">
            {{ t('home.dashboard.empty.news') }}
          </p>

          <template v-else>
            <div class="flex items-start justify-between gap-4 mb-2">
              <div class="flex flex-wrap items-center gap-x-2 min-w-0">
                <h2 class="m-0! text-2xl leading-tight font-heading font-bold break-words">{{ latest.title }}</h2>
                <v-chip v-if="isNew(latest)" color="success" variant="flat" density="comfortable" size="small">{{ t('home.dashboard.newBadge') }}</v-chip>
              </div>
              <div class="flex flex-col items-end shrink-0">
                <div class="flex items-center gap-2">
                  <UserAvatar :user-id="latest.owner ?? undefined" size="24"/>
                  <span class="text-sm font-medium">{{ authorName }}</span>
                </div>
                <time :datetime="latest.createdAt ?? undefined" class="mt-2 text-xs text-medium-emphasis">{{ formatDate(latest.createdAt) }}</time>
              </div>
            </div>
            <p v-if="latest.summary" class="text-sm text-medium-emphasis mb-3">{{ latest.summary }}</p>
            <div class="flex items-center justify-between flex-wrap gap-3">
              <router-link :to="newsPath(latest)" class="inline-flex items-center gap-1 font-semibold text-warning hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                {{ t('home.dashboard.readMore') }}
                <v-icon aria-hidden="true" size="18">mdi:arrow-right</v-icon>
              </router-link>
              <v-chip density="comfortable" size="small" variant="tonal">
                <template #prepend>
                  <v-icon size="13" style="margin-inline-end: 4px">mdi:comment-outline</v-icon>
                </template>
                {{ commentCount }}
              </v-chip>
            </div>
          </template>
        </template>
      </v-card-text>
    </v-card>
    </div>
    </v-col>
  </Can>
</template>
