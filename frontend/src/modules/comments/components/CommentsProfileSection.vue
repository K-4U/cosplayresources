<script lang="ts" setup>
import {defineAsyncComponent} from 'vue'
import {useI18n} from 'vue-i18n'
import {useData} from '@/composables/useData'
import {useCommentParents} from '@/modules/comments/composables/useCommentParents'
import ProfileItemsSection from '@/modules/users/components/profile/ProfileItemsSection.vue'

const props = defineProps<{ userId: string }>()

const emit = defineEmits<{ count: [count: number] }>()

// Async: it reads useAuth, and modules are imported by the ability plugin that useAuth itself imports.
const DeletedCommentsModSection = defineAsyncComponent(() => import('./DeletedCommentsModSection.vue'))

const {t} = useI18n()
const client = useData()
const {loadCommentParents} = useCommentParents()

async function load() {
  const {data: comments} = await client.models.Comment.list({
    filter: {owner: {contains: props.userId}, deleted: {ne: true}}
  })
  const parents = await loadCommentParents(comments)

  return comments.filter(comment => parents[comment.id]).map(comment => ({
    id: comment.id,
    to: parents[comment.id].to,
    title: `${t('publicProfile.commentOn')} ${parents[comment.id].title}`,
    subtitle: comment.content ?? undefined,
    fallbackIcon: 'mdi:comment-outline',
  }))
}
</script>

<template>
  <div>
    <ProfileItemsSection :empty-text="t('publicProfile.empty.commentsText')" :load="load" subject="Comment" @count="emit('count', $event)"/>
    <DeletedCommentsModSection :user-id="userId"/>
  </div>
</template>
