<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import {computed} from 'vue'
import type {RelatedItem} from '@/components/ui/RelatedItemsCard.vue'
import ProfileItemsSection from '@/modules/users/components/profile/ProfileItemsSection.vue'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useCommentDeletion} from '../composables/useCommentDeletion'

/** Moderators and admins only: the comments this member wrote that were deleted, from the audit trail. */
const props = defineProps<{ userId: string }>()

const {t} = useI18n()
const {isAdmin, isModerator} = useAuth()
const {loadDeletionsBy} = useCommentDeletion()

const isStaff = computed(() => isAdmin.value || isModerator.value)

const EXCERPT_LENGTH = 100

async function load(): Promise<RelatedItem[]> {
  const deletions = await loadDeletionsBy(props.userId)
  return deletions.map((deletion) => {
    const text = (deletion.oldValue ?? '').replace(/\s+/g, ' ').trim()
    const byAuthor = deletion.actorId === deletion.targetUserId
    const who = byAuthor
        ? t('comments.mod.deletedByAuthor')
        : t('comments.mod.deletedByModerator', {name: deletion.actorName || t('comments.anonymous')})
    const reason = deletion.reason ? ` · ${t('comments.mod.reason', {reason: deletion.reason})}` : ''
    return {
      id: deletion.id,
      to: deletion.entityPath || '/',
      title: text ? `${text.slice(0, EXCERPT_LENGTH)}${text.length > EXCERPT_LENGTH ? '…' : ''}` : t('comments.mod.noText'),
      subtitle: `${who} · ${deletion.createdAt.slice(0, 10)}${reason}`,
      fallbackIcon: 'mdi:comment-remove-outline',
    }
  })
}
</script>

<template>
  <section v-if="isStaff" :aria-label="t('comments.mod.profileTitle')" class="mt-6">
    <h3 class="m-0 mb-3 flex items-center gap-2 text-lg font-heading font-bold">
      <v-icon color="warning" size="20">mdi:shield-account-outline</v-icon>
      {{ t('comments.mod.profileTitle') }}
    </h3>
    <ProfileItemsSection :empty-text="t('comments.mod.profileEmpty')" :load="load" subject="Comment"/>
  </section>
</template>
