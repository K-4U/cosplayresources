<script lang="ts" setup>
import {computed, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {Can, useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'
import type {Schema} from '@amplify/data/resource'

const props = defineProps<{ userId: string }>()

const {t} = useI18n()
const {can} = useAbility<AppAbility>()
const client = useData()

const permission = {action: 'read', subject: 'Comment'} as const
const permitted = computed(() => can(permission.action, permission.subject))

type CommentContext = { title: string; route: string }
const items = ref<Schema['Comment']['type'][]>([])
const contextMap = ref<Record<string, CommentContext>>({})
const loading = ref(true)

function truncate(text?: string | null, limit = 200) {
  if (!text) return ''
  return text.length > limit ? `${text.slice(0, limit).trimEnd()}…` : text
}

async function enrichComments(comments: Schema['Comment']['type'][]) {
  const storeIds = [...new Set(comments.map(c => c.storeId).filter(Boolean) as string[])]
  const tipIds = [...new Set(comments.map(c => (c as any).tipId).filter(Boolean) as string[])]
  const newsIds = [...new Set(comments.map(c => c.newsItemId).filter(Boolean) as string[])]

  const [storeResults, tipResults, newsResults] = await Promise.all([
    Promise.all(storeIds.map(id => client.models.Store.get({id}).catch((err: unknown) => { captureHandledError(err, { context: 'CommentsProfileSection.fetchRecord' }); return null; }))),
    Promise.all(tipIds.map(id => (client.models.Tip as any).get({id}).catch((err: unknown) => { captureHandledError(err, { context: 'CommentsProfileSection.fetchRecord' }); return null; }))),
    Promise.all(newsIds.map(id => (client.models.NewsItem as any).get({id}).catch((err: unknown) => { captureHandledError(err, { context: 'CommentsProfileSection.fetchRecord' }); return null; }))),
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
    const res = await client.models.Comment.list({
      filter: {owner: {contains: props.userId}, deleted: {ne: true}}
    })
    items.value = res.data
    await enrichComments(res.data)
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <Can :I="permission.action" :a="permission.subject">
  <v-card class="tactile-card mb-4" elevation="0">
    <v-card-text class="pa-6">
      <div class="d-flex align-center ga-2 mb-4">
        <v-icon color="success">mdi:comment-outline</v-icon>
        <span class="text-title-large font-weight-bold">{{ t('publicProfile.tabs.comments') }}</span>
        <v-chip v-if="!loading" color="success" size="small" variant="tonal">{{ items.length }}</v-chip>
      </div>

      <template v-if="loading">
        <v-skeleton-loader v-for="i in 2" :key="`comment-sk-${i}`" class="mb-3" type="article"/>
      </template>
      <template v-else-if="items.length">
        <v-card v-for="comment in items" :key="comment.id"
                :to="contextMap[comment.id]?.route"
                class="mb-3" variant="tonal">
          <v-card-text class="pb-2">
            <div v-if="contextMap[comment.id]" class="text-body-small text-medium-emphasis mb-1">
              {{ t('publicProfile.commentOn') }}
              <router-link :to="contextMap[comment.id].route"
                           class="text-primary text-decoration-none font-weight-medium"
                           @click.stop>
                {{ contextMap[comment.id].title }}
              </router-link>
            </div>
            <div class="text-body-medium">{{ truncate(comment.content, 200) }}</div>
          </v-card-text>
        </v-card>
      </template>
      <v-empty-state v-else
                     :text="t('publicProfile.empty.commentsText')"
                     :title="t('publicProfile.empty.commentsTitle')"
                     icon="mdi:comment-off-outline"/>
    </v-card-text>
  </v-card>
  </Can>
</template>
