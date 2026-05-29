<script lang="ts" setup>
import {computed, onMounted, provide, ref} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import type {Schema} from '../../../amplify/data/resource'
import AppBreadcrumbs from '../../components/layout/AppBreadcrumbs.vue'
import CenteredSpinner from '../../components/feedback/CenteredSpinner.vue'
import EmptyState from '../../components/feedback/EmptyState.vue'
import ConfirmDialog from '../../components/ui/ConfirmDialog.vue'
import MarkdownRenderer from '../../components/ui/MarkdownRenderer.vue'
import {useAuditLog} from '../../composables/useAuditLog'
import {useData} from '../../composables/useData'
import {useAuth} from '../../modules/auth/composables/useAuth'
import {useProfileCache} from '../../composables/useProfileCache'
import CommentEditor from '../../modules/resources/components/CommentEditor.vue'
import CommentThread, {type CommentWithMeta} from '../../modules/resources/components/CommentThread.vue'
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
const commentRoots = ref<CommentWithMeta[]>([])
const loading = ref(true)
const submittingTop = ref(false)
const submittingReply = ref(false)
const activeReplyId = ref<string | null>(null)
const activeReplyContent = ref('')
const totalComments = ref(0)

provide('submitReply', submitReply)
provide('activeReplyId', activeReplyId)
provide('activeReplyContent', activeReplyContent)
provide('submittingReply', submittingReply)
provide('onCommentDeleted', (id: string) => {
  removeFromTree(commentRoots.value, id)
  totalComments.value = Math.max(0, totalComments.value - 1)
})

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

async function loadAllComments(): Promise<Schema['Comment']['type'][]> {
  const all: Schema['Comment']['type'][] = []
  let token: string | null | undefined = undefined

  do {
    const options: Record<string, unknown> = {filter: {newsItemId: {eq: newsId}}}
    if (token) options.nextToken = token
    const {data, nextToken} = await client.models.Comment.list(options as any)
    all.push(...data)
    token = nextToken
  } while (token)

  return all
}

function buildTree(flat: CommentWithMeta[]) {
  const map = new Map<string, CommentWithMeta>()
  flat.forEach(comment => map.set(comment.id, {...comment, replies: []}))

  const roots: CommentWithMeta[] = []
  map.forEach(comment => {
    if (comment.parentCommentId && map.has(comment.parentCommentId)) {
      map.get(comment.parentCommentId)?.replies.push(comment)
    } else {
      roots.push(comment)
    }
  })

  roots.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  map.forEach(comment => comment.replies.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()))

  return roots
}

async function fetchData() {
  loading.value = true
  try {
    const {data} = await client.models.NewsItem.get({id: newsId})
    newsItem.value = data

    if (data?.title) {
      breadcrumbs.value[2].title = data.title
    }

    const rawComments = await loadAllComments()
    totalComments.value = rawComments.length
    commentRoots.value = buildTree(rawComments.map(comment => ({...comment, replies: []})))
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

async function addTopComment(content: string) {
  if (!user.value) {
    toast.error(t('auth.loginRequired'))
    return
  }

  submittingTop.value = true
  try {
    const {data} = await client.models.Comment.create({content, newsItemId: newsId}, {authMode: 'userPool'})
    if (data) {
      commentRoots.value.unshift({...data, replies: []})
      totalComments.value += 1
      await audit.log({
        entityType: 'Comment',
        entityId: data.id,
        entityLabel: newsItem.value?.title,
        action: 'create',
        newValue: content.slice(0, 500),
      })
    }
    toast.success(t('comments.postSuccess'))
  } catch (error: any) {
    console.error(error)
    toast.error(`${t('comments.postFailed')}: ${error.message || ''}`)
  } finally {
    submittingTop.value = false
  }
}

async function submitReply(parentId: string, content: string) {
  if (!user.value) {
    toast.error(t('auth.loginRequired'))
    return
  }

  submittingReply.value = true
  try {
    const {data} = await client.models.Comment.create({
      content,
      newsItemId: newsId,
      parentCommentId: parentId,
    }, {authMode: 'userPool'})

    if (data) {
      insertReplyInTree(commentRoots.value, parentId, {...data, replies: []})
      totalComments.value += 1
      await audit.log({
        entityType: 'Comment',
        entityId: data.id,
        entityLabel: newsItem.value?.title,
        action: 'create',
        newValue: content.slice(0, 500),
      })
    }
    toast.success(t('comments.postSuccess'))
  } catch (error: any) {
    console.error(error)
    toast.error(`${t('comments.postFailed')}: ${error.message || ''}`)
  } finally {
    submittingReply.value = false
  }
}

function removeFromTree(nodes: CommentWithMeta[], id: string): boolean {
  const index = nodes.findIndex(node => node.id === id)
  if (index !== -1) {
    nodes.splice(index, 1)
    return true
  }

  return nodes.some(node => removeFromTree(node.replies, id))
}

function insertReplyInTree(nodes: CommentWithMeta[], parentId: string, reply: CommentWithMeta): boolean {
  for (const node of nodes) {
    if (node.id === parentId) {
      node.replies.push(reply)
      return true
    }

    if (insertReplyInTree(node.replies, parentId, reply)) {
      return true
    }
  }

  return false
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
      <v-card class="glass-card" elevation="0">
        <v-card-title class="pa-6 pb-4 text-h6 font-weight-bold">
          {{ t('comments.title') }} ({{ totalComments }})
        </v-card-title>
        <v-card-text class="pa-6 pt-0">
          <template v-if="user">
            <CommentEditor
                :loading="submittingTop"
                class="mb-6"
                @submit="addTopComment"
            />
          </template>
          <div v-else class="text-medium-emphasis text-body-2 mb-6">
            <router-link class="text-primary font-weight-bold text-decoration-none" to="/login">
              {{ t('auth.loginToComment') }}
            </router-link>
          </div>

          <div class="d-flex flex-column ga-4 mt-4">
            <CommentThread
                v-for="root in commentRoots"
                :key="root.id"
                :comment="root"
            />
            <EmptyState
                v-if="commentRoots.length === 0"
                :title="t('comments.noComments')"
                icon="mdi:comment-off-outline"
            />
          </div>
        </v-card-text>
      </v-card>
    </template>

    <v-alert v-else type="error" variant="tonal">{{ t('news.notFound') }}</v-alert>
  </v-container>
</template>
