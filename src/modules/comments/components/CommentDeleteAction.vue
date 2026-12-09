<script lang="ts" setup>
import {computed, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import {captureHandledError, trackEvent} from '@/plugins/sentry'
import {useToastStore} from '@/stores/toast'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useCommentDeletion} from '../composables/useCommentDeletion'

const props = defineProps<{
  comment: Schema['Comment']['type']
}>()

const emit = defineEmits<{ deleted: [] }>()

const MAX_REASON_LENGTH = 500

const {t} = useI18n()
const toast = useToastStore()
const {user} = useAuth()
const {softDeleteComment} = useCommentDeletion()

const deleting = ref(false)
const confirmOpen = ref(false)
/** The comment's actions menu and the actions dialog open the confirm from outside. */
defineExpose({open: () => (confirmOpen.value = true)})
const reason = ref('')

/** A moderator or admin removing someone else's comment may leave a note for the audit trail. */
const removesSomeoneElsesComment = computed(() => Boolean(props.comment.owner) && props.comment.owner !== user.value?.userId)

async function remove() {
  deleting.value = true
  try {
    await softDeleteComment(props.comment.id, removesSomeoneElsesComment.value ? reason.value : undefined)
    trackEvent('comment_deleted', {by: removesSomeoneElsesComment.value ? 'moderator' : 'author'})
    reason.value = ''
    emit('deleted')
    toast.success(t('comments.delete.success'))
  } catch (err: any) {
    captureHandledError(err, {context: 'CommentDeleteAction.delete'})
    toast.error(`${t('comments.delete.failed')}: ${err.message || ''}`)
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <ConfirmDialog v-model="confirmOpen" :loading="deleting" :message="t('comments.delete.confirm')" @confirm="remove">
    <v-textarea
        v-if="removesSomeoneElsesComment"
        v-model="reason"
        :counter="MAX_REASON_LENGTH"
        :hint="t('comments.delete.reason.hint')"
        :label="t('comments.delete.reason.label')"
        :maxlength="MAX_REASON_LENGTH"
        auto-grow
        persistent-hint
        rows="2"
    />
  </ConfirmDialog>
</template>
