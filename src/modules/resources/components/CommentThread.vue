<script setup lang="ts">
import {inject, ref} from 'vue'
import type {Schema} from '../../../../amplify/data/resource'
import UserAvatar from '../../auth/components/UserAvatar.vue'
import MarkdownRenderer from '../../../components/ui/MarkdownRenderer.vue'
import CommentEditor from './CommentEditor.vue'

export type CommentWithMeta = Schema['Comment']['type'] & {
  profile?: Schema['Profile']['type'] | null
  replies: CommentWithMeta[]
}

const props = defineProps<{
  comment: CommentWithMeta
  depth?: number
}>()

// Injected from the page — avoids prop-drilling callbacks down N levels
const submitReply = inject<(parentId: string, content: string) => Promise<void>>('submitReply')!
const activeReplyId = inject<ReturnType<typeof ref<string | null>>>('activeReplyId')!
const activeReplyContent = inject<ReturnType<typeof ref<string>>>('activeReplyContent')!
const submittingReply = inject<ReturnType<typeof ref<boolean>>>('submittingReply')!

const depth = props.depth ?? 0
const MAX_INDENT = 4

function authorLabel(comment: CommentWithMeta) {
  return comment.profile?.nickname || comment.profile?.username || 'Anonymous'
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleString('en-GB', {day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'})
}

function openReply(comment: CommentWithMeta) {
  if (activeReplyId.value === comment.id) {
    activeReplyId.value = null
    activeReplyContent.value = ''
  } else {
    activeReplyId.value = comment.id
    activeReplyContent.value = ''
  }
}

function openQuote(comment: CommentWithMeta) {
  const author = authorLabel(comment)
  const lines = comment.content?.split('\n') ?? []
  // Prefix every line with > (including blanks) for proper blockquote
  const quoted = lines.map(l => `> ${l}`).join('\n')
  activeReplyId.value = comment.id
  activeReplyContent.value = `> **${author}** wrote:\n${quoted}\n\n`
}

async function handleReplySubmit(parentId: string, content: string) {
  await submitReply(parentId, content)
  activeReplyId.value = null
  activeReplyContent.value = ''
}
</script>

<template>
  <div :class="['comment-node', depth > 0 && 'comment-node--reply']">
    <!-- Comment body -->
    <div class="comment-body glass-card rounded-xl mb-1" style="padding: 16px 20px">
      <!-- Header: avatar | name (link) | date pushed right -->
      <div class="d-flex align-center mb-3" style="gap: 10px">
        <UserAvatar :profile="comment.profile ?? null" size="32" style="flex-shrink: 0"/>
        <component
            :is="comment.profile?.username ? 'router-link' : 'span'"
            :to="comment.profile?.username ? `/profile/@${comment.profile.username}` : undefined"
            :class="comment.profile?.username ? 'text-primary' : ''"
            class="font-weight-semibold text-body-2 text-decoration-none"
        >
          {{ authorLabel(comment) }}
        </component>
        <span class="text-caption text-medium-emphasis" style="margin-left: auto; white-space: nowrap">
          {{ formatDate(comment.createdAt) }}
        </span>
      </div>

      <!-- Content rendered as markdown -->
      <MarkdownRenderer :content="comment.content ?? ''" class="text-body-2" compact/>

      <!-- Divider before action buttons -->
      <v-divider class="mt-4 mb-2" opacity="0.25"/>

      <!-- Action buttons -->
      <div class="d-flex align-center gap-4">
        <v-btn
            class="text-none"
            density="compact"
            prepend-icon="mdi-reply"
            size="x-small"
            variant="text"
            @click="openReply(comment)"
        >
          {{ activeReplyId === comment.id ? 'Cancel reply' : 'Reply' }}
        </v-btn>
        <v-btn
            class="text-none"
            density="compact"
            prepend-icon="mdi-format-quote-open"
            size="x-small"
            variant="text"
            @click="openQuote(comment)"
        >
          Quote
        </v-btn>
      </div>
    </div>

    <!-- Inline reply editor -->
    <div v-if="activeReplyId === comment.id" class="reply-editor-wrap mb-2">
      <CommentEditor
          :initial-content="activeReplyContent"
          :loading="submittingReply"
          placeholder="Write a reply…"
          show-cancel
          submit-label="Post Reply"
          @cancel="activeReplyId = null; activeReplyContent = ''"
          @submit="handleReplySubmit(comment.id, $event)"
      />
    </div>

    <!-- Nested replies -->
    <div v-if="comment.replies.length" :class="['replies-container', depth < MAX_INDENT && 'replies-indented']">
      <CommentThread
          v-for="reply in comment.replies"
          :key="reply.id"
          :comment="reply"
          :depth="depth + 1"
      />
    </div>
  </div>
</template>

<style scoped>
.comment-node {
  position: relative;
}

.comment-node--reply {
  position: relative;
}

.replies-indented {
  padding-left: 20px;
  border-left: 2px solid rgba(var(--v-border-color), 0.2);
  margin-left: 14px;
  margin-top: 4px;
}

.reply-editor-wrap {
  margin-left: 14px;
  margin-top: 4px;
  padding-left: 20px;
  border-left: 2px solid rgb(var(--v-theme-primary), 0.4);
}
</style>
