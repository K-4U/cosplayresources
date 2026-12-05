<script setup lang="ts">
import {subject} from '@casl/ability'
import {computed, inject, ref, useTemplateRef, type Ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import type {Schema} from '@amplify/data/resource'
import RelativeDate from '@/components/ui/RelativeDate.vue'
import UserAvatar from '@/modules/users/components/UserAvatar.vue'
import MarkdownRenderer from '../../../components/ui/MarkdownRenderer.vue'
import CommentEditor from './CommentEditor.vue'
import CommentDeleteAction from './CommentDeleteAction.vue'
import DeletedCommentModDetail from './DeletedCommentModDetail.vue'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useData} from '@/composables/useData'
import {useAuditLog} from '@/composables/useAuditLog'
import {useToastStore} from '@/stores/toast'
import {captureHandledError} from '@/plugins/sentry'
import {useProfileCache} from '@/composables/useProfileCache'
import {wasEdited} from '@/utils/dateFormat'
import {useFeedbackAccess} from '@/modules/feedback/composables/useFeedbackAccess'
import {COMMENTS_MODULE_KEY} from '..'
import {usePageActions} from '@/composables/usePageActions'

const {t} = useI18n()

const COMMENT_TYPE_META: Record<string, { icon: string; color: string; labelKey: string }> = {
  general: {icon: 'mdi:comment-outline', color: 'default', labelKey: 'comments.typeGeneral'},
  question: {icon: 'mdi:help-circle-outline', color: 'info', labelKey: 'comments.typeQuestion'},
  suggestion: {icon: 'mdi:lightbulb-outline', color: 'success', labelKey: 'comments.typeSuggestion'},
  warning: {icon: 'mdi:alert-outline', color: 'warning', labelKey: 'comments.typeWarning'},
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
const audit = useAuditLog()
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
const authorLabel = computed(() => authorProfile.value?.nickname || authorProfile.value?.username || (authorGone.value ? t('comments.deletedUser') : t('comments.anonymous')))
const authorUsername = computed(() => authorProfile.value?.username ?? null)
const commentSubject = (comment: CommentWithMeta) => subject('Comment', comment) as any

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
  activeReplyContent.value = `> **${author}** wrote:\n${quoted}\n\n`
}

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
    await audit.log({
      entityType: 'Comment',
      entityId: props.comment.id,
      action: 'update',
      field: 'content',
      oldValue: (props.comment.content ?? '').slice(0, 500),
      newValue: content.slice(0, 500)
    })
    props.comment.content = content
    ;(props.comment as {updatedAt: string}).updatedAt = data?.updatedAt ?? new Date().toISOString()
    editing.value = false
    toast.success(t('comments.updateSuccess'))
  } catch (err: any) {
    captureHandledError(err, { context: 'CommentThread.editComment' })
    toast.error(`${t('comments.updateFailed')}: ${err.message || ''}`)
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
      <!-- Header: avatar | name (link) | date pushed right -->
      <div class="flex items-center mb-3" style="gap: 10px">
        <template v-if="comment.deleted">
          <v-icon color="medium-emphasis" size="32" style="flex-shrink: 0">mdi:account-off-outline</v-icon>
          <span class="font-semibold text-sm text-medium-emphasis">{{ t('comments.deletedMarker') }}</span>
        </template>
        <template v-else>
          <v-icon v-if="authorGone" aria-hidden="true" color="medium-emphasis" size="32" style="flex-shrink: 0">mdi:account-off-outline</v-icon>
          <UserAvatar v-else :user-id="comment.owner" size="32" style="flex-shrink: 0"/>
          <component
              :is="authorUsername ? 'router-link' : 'span'"
              :class="authorUsername ? 'text-primary' : ''"
              :to="authorUsername ? `/profile/@${authorUsername}` : undefined"
              class="font-semibold text-sm no-underline"
          >
            {{ authorLabel }}
          </component>
          <v-chip
              v-if="comment.commentType && COMMENT_TYPE_META[comment.commentType]"
              :color="COMMENT_TYPE_META[comment.commentType].color"
              :prepend-icon="COMMENT_TYPE_META[comment.commentType].icon"
              size="x-small"
              variant="tonal"
          >
            {{ t(COMMENT_TYPE_META[comment.commentType].labelKey) }}
          </v-chip>
          <!-- A plain span, not a v-chip: the global chip style forces a neutral fill that a color can't override. -->
          <span
              v-if="authorVote"
              :class="authorVote > 0 ? 'border-success bg-success text-on-success' : 'border-error bg-error text-on-error'"
              class="inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] leading-4 font-semibold whitespace-nowrap"
          >
            <v-icon size="13">{{ authorVote > 0 ? 'mdi:check-circle' : 'mdi:close-circle' }}</v-icon>
            {{ voteParentField === 'storeId'
              ? t(authorVote > 0 ? 'stores.recommended' : 'stores.notRecommended')
              : t(authorVote > 0 ? 'tips.workedForMe' : 'tips.didNotWork') }}
          </span>
        </template>
        <span class="text-xs text-medium-emphasis" style="margin-left: auto; white-space: nowrap">
          <RelativeDate :date="comment.createdAt"/>
          <!-- A moderator's replacement says so (the Lambda sets the mark); any other edit is the plain "edited". -->
          <span v-if="comment.editedByModeratorAt" data-testid="edited-by-moderator">&nbsp;· {{ t('comments.feedback.editedByModerator') }}</span>
          <span v-else-if="commentWasEdited(comment)">&nbsp;{{ t('common.edited') }}</span>
        </span>
      </div>

      <!-- Deleted placeholder -->
      <template v-if="comment.deleted">
        <p class="text-sm text-medium-emphasis italic">{{ t('comments.deletedPlaceholder') }}</p>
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
        <MarkdownRenderer :content="comment.content ?? ''" class="text-sm" compact/>
      </template>

      <!-- Divider + action buttons — hidden when editing or deleted -->
      <template v-if="!editing">
        <v-divider class="mt-4 mb-2" opacity="0.25"/>

        <div class="flex items-center gap-4">
          <!-- Reply & Quote — only for logged-in users on non-deleted comments -->
          <template v-if="!comment.deleted && !!user">
            <v-btn variant="text"

                density="compact"
                prepend-icon="mdi:reply"
                size="x-small"
                @click="openReply(comment)"
            >
              {{ activeReplyId === comment.id ? t('comments.cancelReply') : t('comments.reply') }}
            </v-btn>
            <v-btn variant="text"

                density="compact"
                prepend-icon="mdi:format-quote-open"
                size="x-small"
                @click="openQuote(comment)"
            >
              {{ t('comments.quote') }}
            </v-btn>
          </template>

          <!-- Edit & Delete — for owner/mod/admin on non-deleted comments -->
          <template v-if="canEditComment(comment) || canDeleteComment(comment)">
            <v-btn variant="text"
                v-if="canEditComment(comment)"
                density="compact"
                prepend-icon="mdi:pencil-outline"
                size="x-small"
                @click="startEdit"
            >
              {{ t('common.edit') }}
            </v-btn>
            <CommentDeleteAction v-if="canDeleteComment(comment)" ref="deleteAction" :comment="comment" @deleted="handleDeleted"/>
          </template>

          <!-- Report — everyone but the author, on a comment that is still there; a guest is asked to sign in -->
          <v-btn
              v-if="canReport && reportComment"
              :aria-label="t('comments.feedback.actions.reportBy', {author: authorLabel})"
              class="ml-auto"
              density="compact"
              prepend-icon="mdi:flag-outline"
              size="x-small"
              variant="text"
              @click="reportComment(comment)"
          >
            {{ t('comments.feedback.actions.report') }}
          </v-btn>
        </div>
      </template>
    </div>

    <!-- Inline reply editor -->
    <div v-if="activeReplyId === comment.id" class="mb-2 ml-3.5 mt-1 border-l-2 border-primary/40 pl-5">
      <CommentEditor
          :initial-content="activeReplyContent"
          :loading="submittingReply"
          :placeholder="t('comments.replyPlaceholder')"
          :submit-label="t('comments.postReply')"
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
