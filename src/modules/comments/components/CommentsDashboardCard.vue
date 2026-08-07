<script lang="ts" setup>
import {computed, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {Can, useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'
import type {Schema} from '@amplify/data/resource'

const {t} = useI18n()
const {can} = useAbility<AppAbility>()
const client = useData()

type CommentContext = { title: string; route: string }
const items = ref<Schema['Comment']['type'][]>([])
const contextMap = ref<Record<string, CommentContext>>({})
const loading = ref(true)
const permission = {action: 'read', subject: 'Comment'} as const
const permitted = computed(() => can(permission.action, permission.subject))

async function enrichComments(comments: Schema['Comment']['type'][]) {
  const storeIds = [...new Set(comments.map(c => c.storeId).filter(Boolean) as string[])]
  const tipIds = [...new Set(comments.map(c => (c as any).tipId).filter(Boolean) as string[])]
  const newsIds = [...new Set(comments.map(c => c.newsItemId).filter(Boolean) as string[])]

  const [storeResults, tipResults, newsResults] = await Promise.all([
    Promise.all(storeIds.map(id => client.models.Store.get({id}).catch((err: unknown) => { captureHandledError(err, { context: 'CommentsDashboardCard.fetchRecord' }); return null; }))),
    Promise.all(tipIds.map(id => (client.models.Tip as any).get({id}).catch((err: unknown) => { captureHandledError(err, { context: 'CommentsDashboardCard.fetchRecord' }); return null; }))),
    Promise.all(newsIds.map(id => (client.models.NewsItem as any).get({id}).catch((err: unknown) => { captureHandledError(err, { context: 'CommentsDashboardCard.fetchRecord' }); return null; }))),
  ])

  const map: Record<string, CommentContext> = {}
  for (const c of comments) {
    if (c.storeId) {
      const store = storeResults[storeIds.indexOf(c.storeId)]?.data
      map[c.id] = {title: store?.name ?? t('home.dashboard.onAStore'), route: `/stores/${c.storeId}`}
    } else if ((c as any).tipId) {
      const tip = tipResults[tipIds.indexOf((c as any).tipId)]?.data
      map[c.id] = {title: tip?.title ?? t('home.dashboard.onATip'), route: `/tips/${(c as any).tipId}`}
    } else if (c.newsItemId) {
      const news = newsResults[newsIds.indexOf(c.newsItemId)]?.data
      map[c.id] = {title: news?.title ?? t('home.dashboard.onNews'), route: `/news/${c.newsItemId}`}
    }
  }
  contextMap.value = map
}

onMounted(async () => {
  if (!permitted.value) return
  try {
    const res = await client.models.Comment.list()
    const byDate = (a: { createdAt?: string | null }, b: { createdAt?: string | null }) =>
        (b.createdAt ?? '').localeCompare(a.createdAt ?? '')
    const recent = [...res.data].sort(byDate).slice(0, 5)
    items.value = recent
    await enrichComments(recent)
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <Can :I="permission.action" :a="permission.subject">
    <v-col cols="12" md="4">
    <v-card class="tactile-card h-100" elevation="0">
      <v-card-text class="pa-6">
        <div class="d-flex align-center ga-2 mb-4">
          <v-icon color="success">mdi:comment-outline</v-icon>
        <v-card-title class="pa-0 text-title-large font-weight-bold">{{ t('home.dashboard.recentComments') }}</v-card-title>
        </div>
        <template v-if="loading">
          <v-skeleton-loader v-for="i in 3" :key="`cs-${i}`" class="mb-3" type="list-item-two-line"/>
        </template>
        <template v-else-if="items.length">
          <v-list class="dashboard-list bg-transparent pa-0" role="presentation">
            <v-list-item
                v-for="comment in items"
                :key="comment.id"
                :to="contextMap[comment.id]?.route"
                class="px-2 mb-1"
                rounded="lg"
            >
              <template #prepend>
                <v-icon color="success" size="20">mdi:comment</v-icon>
              </template>
              <template #title>
                <span class="text-body-medium">
                  {{ comment.content ? comment.content.slice(0, 80) + (comment.content.length > 80 ? '…' : '') : '' }}
                </span>
              </template>
              <template v-if="contextMap[comment.id]" #subtitle>
                <span class="text-body-small text-medium-emphasis">
                  {{ t('home.dashboard.commentOn') }}
                  <span class="text-primary font-weight-medium">{{ contextMap[comment.id].title }}</span>
                </span>
              </template>
            </v-list-item>
          </v-list>
        </template>
        <p v-else class="text-body-medium text-medium-emphasis font-italic">{{ t('home.dashboard.noComments') }}</p>
      </v-card-text>
    </v-card>
    </v-col>
  </Can>
</template>

<style scoped>
.dashboard-list :deep(.v-list-item__prepend) {
  display: flex;
  inline-size: 1.75rem;
  justify-content: center;
  margin-inline-end: 0.75rem;
  min-inline-size: 1.75rem;
}
</style>
