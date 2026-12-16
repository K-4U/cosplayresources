<script lang="ts" setup>
import {computed, nextTick, provide, ref, useTemplateRef, watch} from 'vue'
import {useRoute} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {Can, useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useToastStore} from '@/stores/toast'
import {usePageActions} from '@/composables/usePageActions'
import FeedbackReportDialog from '@/modules/feedback/components/FeedbackReportDialog.vue'
import FeedbackSignInDialog from '@/modules/feedback/components/FeedbackSignInDialog.vue'
import {useTargetFeedback} from '@/modules/feedback/composables/useTargetFeedback'
import {useFeedbackDialog} from '@/modules/feedback/composables/useFeedbackDialog'
import {COMMENTS_MODULE_KEY, CommentModule} from '..'
import CommentEditor from './CommentEditor.vue'
import CommentThread, {type CommentWithMeta} from './CommentThread.vue'
import {loadAllVotes} from '../votes'

type ParentField = 'storeId' | 'tipId' | 'newsItemId'

const props = defineProps<{
  parentId: string
  parentField: ParentField
  // Heading text; falls back to the generic "Comments"
  title?: string
  voteVersion?: number
  /** Owner of the thing commented on; their comments get an author mark. */
  parentOwner?: string | null
}>()

const {t} = useI18n()
const {can} = useAbility<AppAbility>()
const client = useData()
const route = useRoute()
const toast = useToastStore()
const {user} = useAuth()

const permission = {action: 'read', subject: 'Comment'} as const

// "Write a comment": scrolls to the editor, opens it and puts the cursor in it.
const editorBox = useTemplateRef<HTMLElement>('editorBox')
async function focusEditor() {
  const box = editorBox.value
  if (!box) return
  box.scrollIntoView({block: 'center'})
  box.querySelector<HTMLElement>('input[readonly]')?.click()
  await nextTick()
  box.querySelector<HTMLElement>('[contenteditable="true"], textarea')?.focus()
}
usePageActions(() => [
  {id: 'comment.write', labelKey: 'actions.writeComment', icon: 'mdi:comment-plus-outline', key: 'c', permitted: () => !!user.value && active.value, run: focusEditor},
])
const permitted = computed(() => can(permission.action, permission.subject))
const active = computed(() => CommentModule.enabled() && permitted.value)

const commentRoots = ref<CommentWithMeta[]>([])
const totalComments = ref(0)
const loading = ref(false)
const submittingTop = ref(false)
const submittingReply = ref(false)
const activeReplyId = ref<string | null>(null)
const activeReplyContent = ref('')
const highlightedCommentId = ref<string | null>(null)

// CommentThread deep-injects these without needing explicit prop-drilling
provide('submitReply', submitReply)
provide('activeReplyId', activeReplyId)
provide('activeReplyContent', activeReplyContent)
provide('submittingReply', submittingReply)
provide('highlightedCommentId', highlightedCommentId)
provide('parentOwner', computed(() => props.parentOwner))

// Reporting a comment: ONE dialog for the whole thread (a comment's own button hands its comment up). Only staff decide a
// report, in the moderators' queue, so nothing is loaded for the comments here (`canDecide` is false).
const reportedComment = ref<CommentWithMeta | null>(null)
const {reportOpen, signInOpen, openReport} = useFeedbackDialog()
const reportFeedback = useTargetFeedback(COMMENTS_MODULE_KEY, () => reportedComment.value?.id, {canDecide: () => false})
/** Guests are asked to sign in first: only people with an account can report. */
provide('reportComment', (comment: CommentWithMeta) => openReport(() => { reportedComment.value = comment }))

const voteByOwner = ref(new Map<string, number>())
let voteRequest = 0
provide('voteByOwner', voteByOwner)
provide('voteParentField', computed(() => props.parentField))
// A deleted comment stays in the thread as [deleted] but no longer counts.
provide('onCommentDeleted', () => {
  totalComments.value = Math.max(0, totalComments.value - 1)
})

// --- Tree helpers ---

function buildTree(flat: CommentWithMeta[]): CommentWithMeta[] {
  const map = new Map<string, CommentWithMeta>()
  flat.forEach(c => map.set(c.id, {...c, replies: []}))

  const roots: CommentWithMeta[] = []
  map.forEach(c => {
    if (c.parentCommentId && map.has(c.parentCommentId)) {
      map.get(c.parentCommentId)!.replies.push(c)
    } else {
      roots.push(c)
    }
  })

  // Roots newest-first; replies oldest-first (thread order)
  roots.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  map.forEach(c => c.replies.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()))
  return roots
}

function insertReplyInTree(nodes: CommentWithMeta[], parentId: string, reply: CommentWithMeta): boolean {
  for (const node of nodes) {
    if (node.id === parentId) {
      node.replies.push(reply)
      return true
    }
    if (insertReplyInTree(node.replies, parentId, reply)) return true
  }
  return false
}

// --- Data loading ---

/** Opens the thread at the comment a `#comment-<id>` link points to; the comments load after the page, so the browser can't. */
async function revealLinkedComment() {
  if (!route.hash.startsWith('#comment-')) return
  await nextTick()
  document.getElementById(route.hash.slice(1))?.scrollIntoView({block: 'center'})
  highlightedCommentId.value = route.hash.slice('#comment-'.length)
  setTimeout(() => { highlightedCommentId.value = null }, 3000)
}

async function loadComments() {
  loading.value = true
  try {
    const all: Schema['Comment']['type'][] = []
    let token: string | null | undefined = undefined
    do {
      const options: {nextToken?: string} = {nextToken: token ?? undefined}
      const {data, nextToken}: {data: Schema['Comment']['type'][]; nextToken?: string | null} = props.parentField === 'storeId'
        ? await client.models.Comment.listCommentByStoreId({storeId: props.parentId}, options)
        : props.parentField === 'tipId'
          ? await client.models.Comment.listCommentByTipId({tipId: props.parentId}, options)
          : await client.models.Comment.listCommentByNewsItemId({newsItemId: props.parentId}, options)
      all.push(...data)
      token = nextToken
    } while (token)

    totalComments.value = all.filter(comment => !comment.deleted).length
    commentRoots.value = buildTree(all.map(c => ({...c, replies: []})))
    await revealLinkedComment()
  } catch (err) {
    captureHandledError(err, { context: 'CommentSection.load' })
    console.error('Failed to load comments:', err)
  } finally {
    loading.value = false
  }
}

async function loadVotes() {
  const request = ++voteRequest
  const field = props.parentField
  const parentId = props.parentId
  if (field === 'newsItemId') {
    voteByOwner.value = new Map()
    return
  }

  try {
    const votes = new Map<string, number>()
    const all = await loadAllVotes(nextToken => field === 'tipId'
      ? client.models.Vote.listVoteByTipId({tipId: parentId}, {nextToken, authMode: 'apiKey'})
      : client.models.Vote.listVoteByStoreId({storeId: parentId}, {nextToken, authMode: 'apiKey'}))
    for (const vote of all) {
      if (vote.owner && vote.value) votes.set(vote.owner, vote.value)
    }
    if (request === voteRequest) voteByOwner.value = votes
  } catch (err) {
    captureHandledError(err, {context: 'CommentSection.loadVotes'})
  }
}

// --- Mutations ---

/**
 * The thread node for a comment that was just created. `deleted` and `owner` carry field-level auth, so Amplify
 * generates a resolver for each other Comment field that returns null in any mutation response (content, parent,
 * type...). Only id, owner and the timestamps come back, so the node is built from what was submitted.
 */
function newThreadNode(created: Schema['Comment']['type'], submitted: Record<string, unknown>): CommentWithMeta {
  return {...created, ...submitted, replies: []} as CommentWithMeta
}

// commentType is tip-specific (worked / didn't work) — undefined for other contexts
async function addTopComment(content: string, commentType?: string | null) {
  if (!user.value) {
    toast.error(t('auth.login.required'))
    return
  }
  submittingTop.value = true
  try {
    const payload: Record<string, unknown> = {content, [props.parentField]: props.parentId}
    if (commentType) payload.commentType = commentType

    const {data} = await client.models.Comment.create(payload as any)
    if (data) {
      commentRoots.value.unshift(newThreadNode(data, payload))
      totalComments.value += 1
    }
    toast.success(t('comments.post.success'))
  } catch (err: any) {
    captureHandledError(err, { context: 'CommentSection.postComment' })
    console.error(err)
    toast.error(`${t('comments.post.failed')}: ${err.message || ''}`)
  } finally {
    submittingTop.value = false
  }
}

async function submitReply(parentId: string, content: string) {
  if (!user.value) {
    toast.error(t('auth.login.required'))
    return
  }
  submittingReply.value = true
  try {
    const payload = {content, [props.parentField]: props.parentId, parentCommentId: parentId}
    const {data} = await client.models.Comment.create(payload as any)

    if (data) {
      insertReplyInTree(commentRoots.value, parentId, newThreadNode(data, payload))
      totalComments.value += 1
      activeReplyId.value = null
      activeReplyContent.value = ''
    }
    toast.success(t('comments.post.success'))
  } catch (err: any) {
    captureHandledError(err, { context: 'CommentSection.postReply' })
    console.error(err)
    toast.error(`${t('comments.post.failed')}: ${err.message || ''}`)
  } finally {
    submittingReply.value = false
  }
}

watch(() => [active.value, props.parentId, props.parentField] as const, ([enabled]) => {
  if (!enabled) return
  void loadComments()
  void loadVotes()
}, {immediate: true})
watch(() => props.voteVersion, () => {
  if (active.value) void loadVotes()
})
</script>

<template>
  <Can v-if="active" :I="permission.action" :a="permission.subject">
  <v-card>
    <header class="mx-6 mt-6 mb-5 flex items-center gap-3 border-b border-line pb-4">
      <v-icon color="primary" size="28">mdi:comment-text-multiple-outline</v-icon>
      <h2 class="m-0 text-[22px] leading-7 font-heading font-bold">{{ title ?? t('comments.title') }} ({{ totalComments }})</h2>
    </header>
    <v-card-text class="p-6 pt-0">
      <div v-if="user" ref="editorBox">
        <!--
          Slot: #editor — override the default CommentEditor.
          Tip detail uses TipCommentEditor which emits (content, commentType).
          The `submit` binding accepts both signatures.
        -->
        <slot :loading="submittingTop" :submit="addTopComment" name="editor">
          <CommentEditor
              :loading="submittingTop"
              class="mb-6"
              @submit="(content) => addTopComment(content)"
          />
        </slot>
      </div>
      <!-- Signed out: a read-only look-alike of the editor whose footer is the way to sign in. -->
      <div v-else class="mb-6 overflow-hidden rounded-lg border border-line">
        <p class="m-0 min-h-20 px-4 pt-3 text-sm text-medium-emphasis">{{ t('comments.placeholder') }}</p>
        <div class="flex items-center justify-between gap-3 border-t border-line px-3 py-2">
          <router-link
              class="inline-flex items-center gap-1.5 text-xs font-medium text-medium-emphasis no-underline hover:text-primary"
              :to="{path: '/login', query: {redirect: route.fullPath}}"
          >
            <v-icon size="14">mdi:lock-outline</v-icon>
            {{ t('comments.loginToJoin') }}
          </router-link>
          <v-btn prepend-icon="mdi:send-outline" disabled size="small">{{ t('comments.post.label') }}</v-btn>
        </div>
      </div>

      <v-progress-linear v-if="loading" class="mb-4" indeterminate/>

      <div class="flex flex-col gap-4 mt-4">
        <CommentThread v-for="root in commentRoots" :key="root.id" :comment="root"/>
        <v-empty-state
            v-if="!loading && commentRoots.length === 0"
            :title="t('comments.noComments')"
            icon="mdi:comment-off-outline"
        />
      </div>
    </v-card-text>
  </v-card>
  <FeedbackReportDialog v-if="reportedComment" v-model="reportOpen" :entity="reportedComment" :feedback="reportFeedback"/>
  <FeedbackSignInDialog v-model="signInOpen" :module="COMMENTS_MODULE_KEY"/>
  </Can>
</template>
