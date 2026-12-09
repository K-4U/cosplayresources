<script setup lang="ts">
import {subject} from '@casl/ability'
import {computed, inject, onBeforeUnmount, ref, useTemplateRef, watch, type Ref} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import type {Schema} from '@amplify/data/resource'
import RelativeDate from '@/components/ui/RelativeDate.vue'
import UserAvatar from '@/modules/users/components/UserAvatar.vue'
import AuthorHoverCard from '@/modules/users/components/AuthorHoverCard.vue'
import GroupPills from '@/modules/users/components/groups/GroupPills.vue'
import MarkdownRenderer from '@/components/ui/MarkdownRenderer.vue'
import CommentEditor from './CommentEditor.vue'
import CommentDeleteAction from './CommentDeleteAction.vue'
import DeletedCommentModDetail from './DeletedCommentModDetail.vue'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useData} from '@/composables/useData'
import {useToastStore} from '@/stores/toast'
import {captureHandledError} from '@/plugins/sentry'
import {useProfileCache} from '@/composables/useProfileCache'
import {wasEdited} from '@/utils/dateFormat'
import {useFeedbackAccess} from '@/modules/feedback/composables/useFeedbackAccess'
import {COMMENTS_MODULE_KEY} from '..'
import {usePageActions} from '@/composables/usePageActions'

const {t} = useI18n()

const COMMENT_TYPE_META: Record<string, { icon: string; color: string; labelKey: string }> = {
  question: {icon: 'mdi:help-circle-outline', color: 'info', labelKey: 'comments.type.short.question'},
  suggestion: {icon: 'mdi:lightbulb-outline', color: 'success', labelKey: 'comments.type.short.suggestion'},
  warning: {icon: 'mdi:alert-outline', color: 'warning', labelKey: 'comments.type.short.warning'},
}

export type CommentWithMeta = Schema['Comment']['type'] & {
  replies: CommentWithMeta[]
}

const props = defineProps<{
  comment: CommentWithMeta
  depth?: number
}>()

const {can} = useAbility<AppAbility>()
const {user, isAdmin, isModerator} = useAuth()
const client = useData()
/** Moderators and admins see who wrote and deleted a [deleted] comment. */
const isStaff = computed(() => isAdmin.value || isModerator.value)
const toast = useToastStore()

// Injected from the store detail page
const submitReply = inject<(parentId: string, content: string) => Promise<void>>('submitReply')!
const activeReplyId = inject<ReturnType<typeof ref<string | null>>>('activeReplyId')!
const activeReplyContent = inject<ReturnType<typeof ref<string>>>('activeReplyContent')!
const submittingReply = inject<ReturnType<typeof ref<boolean>>>('submittingReply')!
/** The comment a `#comment-<id>` link pointed at, shown with a ring for a moment. */
const highlightedCommentId = inject<Ref<string | null>>('highlightedCommentId', ref(null))

// Reporting: offered to everyone but the author on a comment that is still there (guests are asked to sign in). The
// section owns the dialog; staff decide in the moderators' queue.
const reportComment = inject<((comment: CommentWithMeta) => void) | undefined>('reportComment', undefined)
const {canReport} = useFeedbackAccess(COMMENTS_MODULE_KEY, () => props.comment)

const voteByOwner = inject<Ref<Map<string, number>>>('voteByOwner', ref(new Map()))
const voteParentField = inject<Ref<string>>('voteParentField', ref('newsItemId'))
const authorVote = computed(() => voteByOwner.value.get(props.comment.owner ?? ''))

// Self-fetching author profile — used for display name and link only
const {profile: authorProfile, missing: authorGone} = useProfileCache(() => props.comment.owner)

// An account that no longer exists leaves its comments behind, text and all, under this name.
const authorLabel = computed(() => authorProfile.value?.nickname || authorProfile.value?.username || (authorGone.value ? t('comments.deleted.user') : t('comments.anonymous')))
const commentSubject = (comment: CommentWithMeta) => subject('Comment', comment) as any

// "General" is the default and says nothing, so only the other types get a chip.
const typeMeta = computed(() => COMMENT_TYPE_META[props.comment.commentType ?? ''])

/** The owner of the tip the comments are under: their comments are marked as the author's. */
const parentOwner = inject<Ref<string | null | undefined>>('parentOwner', ref(null))
const isParentAuthor = computed(() => !!props.comment.owner && props.comment.owner === parentOwner.value)

const router = useRouter()
const permalink = computed(() => `#comment-${props.comment.id}`)
function goToPermalink() {
  router.replace({hash: permalink.value})
  document.getElementById(`comment-${props.comment.id}`)?.scrollIntoView({block: 'center'})
  highlightedCommentId.value = props.comment.id
  setTimeout(() => { highlightedCommentId.value = null }, 3000)
}
async function copyLink() {
  await navigator.clipboard.writeText(`${window.location.href.split('#')[0]}${permalink.value}`)
  toast.success(t('comments.linkCopied'))
}

const depth = props.depth ?? 0
const MAX_INDENT = 4

// Edit state — local to this comment node
const editing = ref(false)
const savingEdit = ref(false)

function canEditComment(comment: CommentWithMeta) {
  return !comment.deleted && can('update', commentSubject(comment))
}

function canDeleteComment(comment: CommentWithMeta) {
  return !comment.deleted && can('delete', commentSubject(comment))
}

function commentWasEdited(comment: CommentWithMeta) {
  return wasEdited(comment.createdAt, comment.updatedAt)
}

function openReply(comment: CommentWithMeta) {
  editing.value = false
  if (activeReplyId.value === comment.id) {
    activeReplyId.value = null
    activeReplyContent.value = ''
  } else {
    activeReplyId.value = comment.id
    activeReplyContent.value = ''
  }
}

function openQuote(comment: CommentWithMeta) {
  editing.value = false
  const author = authorLabel.value
  const lines = comment.content?.split('\n') ?? []
  const quoted = lines.map(l => `> ${l}`).join('\n')
  activeReplyId.value = comment.id
  activeReplyContent.value = `> **${author}** ${t('comments.quoteAuthor')}\n${quoted}\n\n`
}

// Secondary actions move out of the "⋯" menu into the row as the card gets wider (Reply + menu button take ~180px).
const actionRow = useTemplateRef<HTMLElement>('actionRow')
const actionRowWidth = ref(0)
let actionRowObserver: ResizeObserver | undefined
watch(actionRow, (el) => {
  actionRowObserver?.disconnect()
  if (!el) return
  actionRowObserver = new ResizeObserver(([entry]) => { actionRowWidth.value = entry.contentRect.width })
  actionRowObserver.observe(el)
}, {immediate: true})
onBeforeUnmount(() => actionRowObserver?.disconnect())

const secondaryActions = computed(() => [
  !!user.value && {id: 'quote', icon: 'mdi:format-quote-open', label: t('comments.quote'), run: () => openQuote(props.comment)},
  canEditComment(props.comment) && {id: 'edit', icon: 'mdi:pencil-outline', label: t('common.edit'), run: startEdit},
  {id: 'link', icon: 'mdi:link-variant', label: t('comments.copyLink'), run: copyLink},
].filter(Boolean) as {id: string, icon: string, label: string, run: () => void}[])
const inlineCount = computed(() => Math.max(0, Math.floor((actionRowWidth.value - 200) / 130)))
const inlineActions = computed(() => secondaryActions.value.slice(0, inlineCount.value))
const menuActions = computed(() => secondaryActions.value.slice(inlineCount.value))

async function handleReplySubmit(parentId: string, content: string) {
  await submitReply(parentId, content)
  activeReplyId.value = null
  activeReplyContent.value = ''
}

function startEdit() {
  activeReplyId.value = null
  editing.value = true
}

async function saveEdit(content: string) {
  savingEdit.value = true
  try {
    const {data} = await client.models.Comment.update({id: props.comment.id, content}, {authMode: 'userPool'})
    props.comment.content = content
    ;(props.comment as {updatedAt: string}).updatedAt = data?.updatedAt ?? new Date().toISOString()
    editing.value = false
    toast.success(t('comments.update.success'))
  } catch (err: any) {
    captureHandledError(err, { context: 'CommentThread.editComment' })
    toast.error(`${t('comments.update.failed')}: ${err.message || ''}`)
  } finally {
    savingEdit.value = false
  }
}

// The server (softDeleteComment) already anonymised the row; mirror that here so the thread updates without a reload.
// The comment stays in the tree either way, so replies keep their context.
function handleDeleted() {
  props.comment.content = ''
  props.comment.deleted = true
  props.comment.owner = null
  props.comment.commentType = null
  onDeleted?.(props.comment.id)
}

// Optional inject: the section keeps its comment count in step.
const onDeleted = inject<((id: string) => void) | undefined>('onCommentDeleted', undefined)

// The buttons under the comment, as actions for the dialog. There is one set per comment, so they are only listed once
// something is typed ("reply maker"), and name the author. No keys: which comment a key would mean is not clear.
const deleteAction = useTemplateRef<{ open: () => void }>('deleteAction')
const actionAuthor = () => ({author: authorLabel.value})
usePageActions(() => [
  {
    id: `comment.reply.${props.comment.id}`,
    metricId: 'comment.reply',
    labelKey: 'actions.replyTo',
    labelParams: actionAuthor,
    icon: 'mdi:reply',
    searchOnly: true,
    permitted: () => !props.comment.deleted && !!user.value,
    run: () => openReply(props.comment),
  },
  {
    id: `comment.edit.${props.comment.id}`,
    metricId: 'comment.edit',
    labelKey: 'actions.editCommentBy',
    labelParams: actionAuthor,
    icon: 'mdi:pencil-outline',
    searchOnly: true,
    permitted: () => canEditComment(props.comment),
    run: startEdit,
  },
  {
    id: `comment.delete.${props.comment.id}`,
    metricId: 'comment.delete',
    labelKey: 'actions.deleteCommentBy',
    labelParams: actionAuthor,
    icon: 'mdi:delete-outline',
    searchOnly: true,
    permitted: () => canDeleteComment(props.comment),
    run: () => deleteAction.value?.open(),
  },
  {
    id: `comment.report.${props.comment.id}`,
    metricId: 'comment.report',
    labelKey: 'actions.reportCommentBy',
    labelParams: actionAuthor,
    icon: 'mdi:flag-outline',
    searchOnly: true,
    permitted: () => canReport.value && !!reportComment,
    run: () => reportComment?.(props.comment),
  },
])
</script>

<template>
  <div :id="`comment-${comment.id}`" class="relative scroll-mt-24">
    <!-- Comment body -->
    <div :class="{'ring-2 ring-primary': highlightedCommentId === comment.id}" class="comment-body relative paper mb-1" style="padding: 16px 20px">
      <!-- Header: avatar | name · date (permalink) | author mark | vote -->
      <div class="flex flex-wrap items-center mb-3" style="gap: 6px 10px">
        <v-icon v-if="comment.deleted || authorGone" aria-hidden="true" color="medium-emphasis" size="32" style="flex-shrink: 0">mdi:account-off-outline</v-icon>
        <UserAvatar v-else :user-id="comment.owner" size="32" style="flex-shrink: 0"/>
        <div class="flex flex-wrap items-baseline" style="gap: 0 8px">
          <span v-if="comment.deleted" class="font-semibold text-sm text-medium-emphasis">{{ t('comments.deleted.marker') }}</span>
          <AuthorHoverCard v-else-if="authorProfile?.username" :profile="authorProfile"/>
          <span v-else class="font-semibold text-sm">{{ authorLabel }}</span>
          <span class="text-xs text-medium-emphasis whitespace-nowrap">
            <a :href="permalink" class="text-medium-emphasis no-underline hover:underline" @click.prevent="goToPermalink">
              <RelativeDate :date="comment.createdAt"/>
            </a>
            <!-- A moderator's replacement says so (the Lambda sets the mark); any other edit is the plain "edited". -->
            <span v-if="comment.editedByModeratorAt" data-testid="edited-by-moderator">&nbsp;· {{ t('comments.feedback.editedByModerator') }}</span>
            <span v-else-if="commentWasEdited(comment)">&nbsp;{{ t('common.edited') }}</span>
          </span>
        </div>
        <template v-if="!comment.deleted">
          <GroupPills v-if="authorProfile" :profile="authorProfile"/>
          <!-- A plain span, not a v-chip: the global chip style forces a neutral fill that a color can't override. -->
          <span
              v-if="authorVote"
              :class="authorVote > 0 ? 'border-success bg-success text-on-success' : 'border-error bg-error text-on-error'"
              class="inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] leading-4 font-semibold whitespace-nowrap"
          >
            <v-icon size="13">{{ authorVote > 0 ? 'mdi:check-circle' : 'mdi:close-circle' }}</v-icon>
            {{ voteParentField === 'storeId'
              ? t(authorVote > 0 ? 'stores.recommended' : 'stores.not.recommended')
              : t(authorVote > 0 ? 'tips.workedForMe' : 'tips.didNotWork') }}
          </span>
          <v-chip v-if="isParentAuthor" class="ml-auto shrink-0" prepend-icon="mdi:pencil-outline" size="small">{{ t('comments.tipAuthor') }}</v-chip>
        </template>
      </div>

      <v-chip
          v-if="typeMeta && !comment.deleted"
          :color="typeMeta.color"
          :prepend-icon="typeMeta.icon"
          class="mb-2"
          size="small"
          variant="tonal"
      >
        {{ t(typeMeta.labelKey) }}
      </v-chip>

      <!-- Deleted placeholder -->
      <template v-if="comment.deleted">
        <p class="text-sm text-medium-emphasis italic">{{ t('comments.deleted.placeholder') }}</p>
        <DeletedCommentModDetail v-if="isStaff" :comment="comment"/>
      </template>

      <!-- Inline edit mode -->
      <template v-else-if="editing">
        <CommentEditor
            :initial-content="comment.content ?? ''"
            :loading="savingEdit"
            :placeholder="t('comments.editPlaceholder')"
            :submit-label="t('common.save')"
            show-cancel
            @cancel="editing = false"
            @submit="saveEdit"
        />
      </template>

      <!-- Normal content -->
      <template v-else>
        <MarkdownRenderer :content="comment.content ?? ''" class="text-sm [overflow-wrap:anywhere]" compact/>
      </template>

      <!-- Divider + actions — nothing to do on a deleted comment, and not while editing -->
      <template v-if="!editing && !comment.deleted">
        <v-divider class="mt-4 mb-2" opacity="0.25"/>

        <div ref="actionRow" class="flex items-center gap-2">
          <v-btn v-if="!!user" prepend-icon="mdi:reply" size="small" variant="text" @click="openReply(comment)">
            {{ activeReplyId === comment.id ? t('comments.cancelReply') : t('comments.reply.label') }}
          </v-btn>
          <v-btn
              v-for="action in inlineActions"
              :key="action.id"
              :prepend-icon="action.icon"
              size="small"
              variant="text"
              @click="action.run()"
          >
            {{ action.label }}
          </v-btn>

          <v-menu v-if="menuActions.length || (canReport && reportComment) || canDeleteComment(comment)" location="bottom end">
            <template #activator="{props: menuProps}">
              <v-btn
                  :aria-label="t('comments.moreActions')"
                  class="ml-auto"
                  icon="mdi:dots-horizontal"
                  size="small"
                  variant="text"
                  v-bind="menuProps"
              />
            </template>
            <v-list density="compact">
              <v-list-item
                  v-for="action in menuActions"
                  :key="action.id"
                  :prepend-icon="action.icon"
                  :title="action.label"
                  @click="action.run()"
              />
              <v-list-item
                  v-if="canReport && reportComment"
                  prepend-icon="mdi:flag-outline"
                  :title="t('comments.feedback.actions.report.label')"
                  @click="reportComment(comment)"
              />
              <v-list-item
                  v-if="canDeleteComment(comment)"
                  base-color="error"
                  prepend-icon="mdi:delete-outline"
                  :title="t('common.delete')"
                  @click="deleteAction?.open()"
              />
            </v-list>
          </v-menu>
          <CommentDeleteAction v-if="canDeleteComment(comment)" ref="deleteAction" :comment="comment" @deleted="handleDeleted"/>
        </div>
      </template>
    </div>

    <!-- Inline reply editor -->
    <div v-if="activeReplyId === comment.id" class="mb-2 ml-3.5 mt-1 border-l-2 border-primary/40 pl-5">
      <CommentEditor
          :initial-content="activeReplyContent"
          :loading="submittingReply"
          :placeholder="t('comments.reply.placeholder')"
          :submit-label="t('comments.post.reply')"
          show-cancel
          start-expanded
          @cancel="activeReplyId = null; activeReplyContent = ''"
          @submit="handleReplySubmit(comment.id, $event)"
      />
    </div>

    <!-- Nested replies -->
    <div
        v-if="comment.replies.length"
        :class="depth < MAX_INDENT ? 'ml-3.5 mt-1 border-l-2 border-[rgb(var(--v-border-color)/0.2)] pl-5' : ''"
    >
      <CommentThread
          v-for="reply in comment.replies"
          :key="reply.id"
          :comment="reply"
          :depth="depth + 1"
      />
    </div>
  </div>
</template>
