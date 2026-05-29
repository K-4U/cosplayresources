<script setup lang="ts">
import {computed, onMounted, provide, ref} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import type {Schema} from '../../../amplify/data/resource'
import AppBreadcrumbs from '../../components/layout/AppBreadcrumbs.vue'
import CenteredSpinner from '../../components/feedback/CenteredSpinner.vue'
import EmptyState from '../../components/feedback/EmptyState.vue'
import ConfirmDialog from '../../components/ui/ConfirmDialog.vue'
import MarkdownRenderer from '../../components/ui/MarkdownRenderer.vue'
import {useData} from '../../composables/useData'
import {useProfileCache} from '../../composables/useProfileCache'
import {useAuth} from '../../modules/auth/composables/useAuth'
import CommentThread, {type CommentWithMeta} from '../../modules/resources/components/CommentThread.vue'
import ProfileInfoCard from '../../modules/profile/components/ProfileInfoCard.vue'
import SafetyWarningsDisplay from '../../modules/tips/components/SafetyWarningsDisplay.vue'
import SkillLevelDisplay from '../../modules/tips/components/SkillLevelDisplay.vue'
import TipCommentEditor from '../../modules/tips/components/TipCommentEditor.vue'
import TipVoteButtons from '../../modules/tips/components/TipVoteButtons.vue'
import {useToastStore} from '../../stores/toast'

type Tip = Schema['Tip']['type'] & {
  title?: string | null
  content?: string | null
  imageKeys?: string[] | null
  tagIds?: string[] | null
  skillLevel?: number | null
  timeRequired?: string | null
  budgetImpact?: string | null
  requiredMaterials?: string[] | null
  safetyWarnings?: string[] | null
  published?: boolean | null
  owner?: string | null
}

type TipTag = {
  id: string
  name: string
  slug: string
  color?: string | null
}

type TipComment = Schema['Comment']['type'] & {
  tipId?: string | null
  commentType?: string | null
  parentCommentId?: string | null
}

type TipCommentWithMeta = CommentWithMeta & TipComment & {
  replies: TipCommentWithMeta[]
}

const {t} = useI18n()
const client = useData()
const toast = useToastStore()
const route = useRoute()
const router = useRouter()
const {user, isAdmin, checkStatus} = useAuth()
const tipId = (route.params as { id: string }).id

const tip = ref<Tip | null>(null)
const {profile: authorProfile} = useProfileCache(() => tip.value?.owner ?? null)
const tipTags = ref<TipTag[]>([])
const commentRoots = ref<TipCommentWithMeta[]>([])
const loading = ref(true)
const submittingTop = ref(false)
const submittingReply = ref(false)
const deleting = ref(false)
const activeReplyId = ref<string | null>(null)
const activeReplyContent = ref('')
const totalComments = ref(0)

provide('submitReply', submitReply)
provide('activeReplyId', activeReplyId)
provide('activeReplyContent', activeReplyContent)
provide('submittingReply', submittingReply)
provide('onCommentDeleted', (id: string) => {
  if (removeFromTree(commentRoots.value, id)) {
    totalComments.value = Math.max(0, totalComments.value - 1)
  }
})

const breadcrumbs = ref([
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('tips.breadcrumb'), to: '/tips'},
  {title: '...', disabled: true},
])

const canEdit = computed(() => !!tip.value && (isAdmin.value || tip.value.owner === user.value?.userId))

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value))
}

function timeLabel(value: string) {
  const map: Record<string, string> = {
    short: t('tips.timeShort'),
    medium: t('tips.timeMedium'),
    long: t('tips.timeLong'),
  }
  return map[value] ?? value
}

function budgetLabel(value: string) {
  const map: Record<string, string> = {
    saves_money: t('tips.budgetSavesMoney'),
    cheap: t('tips.budgetCheap'),
    average: t('tips.budgetAverage'),
    investment: t('tips.budgetInvestment'),
  }
  return map[value] ?? value
}

async function loadAllComments(): Promise<TipComment[]> {
  const all: TipComment[] = []
  let nextToken: string | null | undefined = undefined

  do {
    const options: Record<string, unknown> = {filter: {tipId: {eq: tipId}}}
    if (nextToken) options.nextToken = nextToken
    const {data, nextToken: token} = await client.models.Comment.list(options as any)
    all.push(...((data ?? []) as TipComment[]))
    nextToken = token
  } while (nextToken)

  return all
}

function buildTree(flat: TipCommentWithMeta[]) {
  const map = new Map<string, TipCommentWithMeta>()
  flat.forEach(comment => map.set(comment.id, {...comment, replies: []}))

  const roots: TipCommentWithMeta[] = []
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

async function loadTipTags(currentTip: Tip) {
  if (!currentTip.tagIds?.length) {
    tipTags.value = []
    return
  }

  const {data} = await (client.models as any).TipTag.list()
  const allTags = (data ?? []) as TipTag[]
  tipTags.value = allTags.filter(tag => currentTip.tagIds?.includes(tag.id))
}

async function loadComments() {
  const rawComments = await loadAllComments()
  totalComments.value = rawComments.length
  commentRoots.value = buildTree(rawComments.map(comment => ({...comment, replies: []} as TipCommentWithMeta)))
}

async function fetchData() {
  loading.value = true
  try {
    await checkStatus({background: true})
    const {data} = await client.models.Tip.get({id: tipId})
    const loadedTip = data as Tip | null

    if (!loadedTip) {
      tip.value = null
      return
    }

    if (loadedTip.published === false && !(isAdmin.value || loadedTip.owner === user.value?.userId)) {
      tip.value = null
      await router.replace('/tips')
      return
    }

    tip.value = loadedTip
    breadcrumbs.value[2].title = loadedTip.title ?? '...'

    await Promise.all([
      loadTipTags(loadedTip),
      loadComments(),
    ])
  } catch (error) {
    console.error('Failed to load tip:', error)
  } finally {
    loading.value = false
  }
}

async function deleteTip() {
  if (!tip.value) return

  deleting.value = true
  try {
    await client.models.Tip.delete({id: tipId}, {authMode: 'userPool'})
    toast.success(t('tips.deleteSuccess'))
    await router.push('/tips')
  } catch (error: any) {
    console.error(error)
    toast.error(`${t('tips.deleteFailed')}: ${error.message || ''}`)
  } finally {
    deleting.value = false
  }
}

async function addTopComment(content: string, commentType: string | null) {
  if (!user.value) {
    toast.error(t('auth.loginRequired'))
    return
  }

  submittingTop.value = true
  try {
    const {data} = await client.models.Comment.create({
      content,
      tipId,
      commentType: commentType ?? undefined,
    } as any, {authMode: 'userPool'})

    const created = data as TipComment | null
    if (created) {
      commentRoots.value.unshift({...created, replies: []} as TipCommentWithMeta)
      totalComments.value += 1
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
      tipId,
      parentCommentId: parentId,
    } as any, {authMode: 'userPool'})

    const created = data as TipComment | null
    if (created) {
      insertReplyInTree(commentRoots.value, parentId, {...created, replies: []} as TipCommentWithMeta)
      totalComments.value += 1
      activeReplyId.value = null
      activeReplyContent.value = ''
    }

    toast.success(t('comments.postSuccess'))
  } catch (error: any) {
    console.error(error)
    toast.error(`${t('comments.postFailed')}: ${error.message || ''}`)
  } finally {
    submittingReply.value = false
  }
}

function removeFromTree(nodes: TipCommentWithMeta[], id: string): boolean {
  const index = nodes.findIndex(node => node.id === id)
  if (index !== -1) {
    nodes.splice(index, 1)
    return true
  }

  return nodes.some(node => removeFromTree(node.replies, id))
}

function insertReplyInTree(nodes: TipCommentWithMeta[], parentId: string, reply: TipCommentWithMeta): boolean {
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

    <template v-else-if="tip">
      <div class="d-flex align-center flex-wrap ga-4 mb-5">
        <v-btn class="text-none" prepend-icon="mdi:arrow-left" rounded="xl" to="/tips" variant="tonal">
          {{ t('tips.backToTips') }}
        </v-btn>
        <v-spacer/>
        <v-btn v-if="canEdit" :to="`/tips/${tip.id}/edit`" class="text-none" prepend-icon="mdi:pencil" rounded="xl"
               variant="tonal">
          {{ t('common.edit') }}
        </v-btn>
        <ConfirmDialog v-if="canEdit" :message="t('tips.deleteConfirm')" @confirm="deleteTip">
          <template #activator="{props: dialogProps}">
            <v-btn :loading="deleting" class="text-none" color="error" prepend-icon="mdi:delete" rounded="xl"
                   v-bind="dialogProps" variant="text">
              {{ t('common.delete') }}
            </v-btn>
          </template>
        </ConfirmDialog>
      </div>

      <v-row class="mb-6">
        <v-col cols="12" md="9">
          <v-card class="glass-card h-100" elevation="0">
            <v-card-text class="pa-6">
              <h1 class="text-h4 font-weight-black text-break mb-2">{{ tip.title }}</h1>
              <div class="d-flex align-center ga-3 text-caption text-medium-emphasis mb-4 flex-wrap">
                <div class="d-flex align-center ga-1">
                  <v-icon size="16">mdi:calendar-outline</v-icon>
                  <span>{{ formatDate(tip.createdAt) }}</span>
                </div>
              </div>

              <div class="d-flex flex-wrap align-center ga-3 mb-6">
                <SkillLevelDisplay :level="tip.skillLevel"/>
                <v-chip v-if="tip.timeRequired" prepend-icon="mdi:clock-outline" variant="tonal">
                  {{ timeLabel(tip.timeRequired) }}
                </v-chip>
                <v-chip v-if="tip.budgetImpact" prepend-icon="mdi:currency-usd" variant="tonal">
                  {{ budgetLabel(tip.budgetImpact) }}
                </v-chip>
              </div>

              <SafetyWarningsDisplay v-if="tip.safetyWarnings?.length" :warnings="tip.safetyWarnings" class="mb-4"/>

              <div v-if="tip.requiredMaterials?.length" class="mb-4">
                <div class="text-caption text-medium-emphasis mb-2">{{ t('tips.fieldMaterials') }}</div>
                <div class="d-flex flex-wrap ga-1">
                  <v-chip v-for="material in tip.requiredMaterials" :key="material" size="small" variant="outlined">
                    {{ material }}
                  </v-chip>
                </div>
              </div>

              <div v-if="tipTags.length" class="d-flex flex-wrap ga-1 mb-6">
                <v-chip v-for="tag in tipTags" :key="tag.id" :color="tag.color || undefined" size="small"
                        variant="tonal">
                  {{ tag.name }}
                </v-chip>
              </div>

              <TipVoteButtons :tip-id="tip.id" class="mb-6"/>

              <v-divider class="my-4"/>

              <MarkdownRenderer :content="tip.content ?? ''" class="text-body-1"/>
            </v-card-text>
          </v-card>
        </v-col>

        <v-col cols="12" md="3">
          <ProfileInfoCard v-if="authorProfile" :profile="authorProfile" :show-edit-button="false"/>
          <v-card v-else-if="tip.owner" class="glass-card" elevation="0">
            <v-card-text class="pa-6 d-flex flex-column align-center ga-3">
              <v-skeleton-loader height="96" type="avatar" width="96"/>
              <v-skeleton-loader type="text" width="120"/>
              <v-skeleton-loader type="text" width="80"/>
            </v-card-text>
          </v-card>
        </v-col>
      </v-row>

      <v-card class="glass-card" elevation="0">
        <v-card-title class="pa-6 pb-4 text-h6 font-weight-bold">
          {{ t('comments.title') }} ({{ totalComments }})
        </v-card-title>
        <v-card-text class="pa-6 pt-0">
          <TipCommentEditor v-if="user" :loading="submittingTop" class="mb-6" @submit="addTopComment"/>
          <div v-else class="text-medium-emphasis text-body-2 mb-6">
            <router-link class="text-primary font-weight-bold text-decoration-none" to="/login">
              {{ t('auth.loginToComment') }}
            </router-link>
          </div>

          <div class="d-flex flex-column ga-4 mt-4">
            <CommentThread v-for="root in commentRoots" :key="root.id" :comment="root"/>
            <EmptyState v-if="commentRoots.length === 0" :title="t('comments.noComments')"
                        icon="mdi:comment-off-outline"/>
          </div>
        </v-card-text>
      </v-card>
    </template>

    <v-alert v-else type="error" variant="tonal">{{ t('tips.notFound') }}</v-alert>
  </v-container>
</template>
