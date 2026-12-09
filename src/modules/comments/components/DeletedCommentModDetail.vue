<script lang="ts" setup>
import {computed, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import RelativeDate from '@/components/ui/RelativeDate.vue'
import MarkdownRenderer from '@/components/ui/MarkdownRenderer.vue'
import {captureHandledError} from '@/plugins/sentry'
import {useProfileCache} from '@/composables/useProfileCache'
import {useCommentDeletion, type CommentDeletion} from '../composables/useCommentDeletion'

/** What moderators and admins see under a [deleted] comment: who wrote it, who deleted it, why, and the original text. */
const props = defineProps<{
  comment: Schema['Comment']['type']
}>()

const {t} = useI18n()
const {loadDeletionOf} = useCommentDeletion()

const deletion = ref<CommentDeletion | null>(null)
const loading = ref(true)
const failed = ref(false)
const showOriginal = ref(false)

const {profile: author} = useProfileCache(() => deletion.value?.targetUserId)
const authorLabel = computed(() => author.value?.nickname || author.value?.username || t('comments.anonymous'))
const authorUsername = computed(() => author.value?.username ?? null)
const deletedByAuthor = computed(() => Boolean(deletion.value?.targetUserId) && deletion.value?.actorId === deletion.value?.targetUserId)

onMounted(async () => {
  try {
    deletion.value = await loadDeletionOf(props.comment.id)
  } catch (err) {
    failed.value = true
    captureHandledError(err, {context: 'DeletedCommentModDetail.load'})
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <section :aria-label="t('comments.mod.title')" class="mt-3 rounded-lg border border-dashed border-line-strong p-3 text-sm">
    <p class="m-0 mb-2 text-xs font-bold tracking-wider text-medium-emphasis uppercase">{{ t('comments.mod.title') }}</p>

    <v-progress-linear v-if="loading" indeterminate/>
    <p v-else-if="failed" class="m-0 text-error">{{ t('comments.mod.loadFailed') }}</p>
    <p v-else-if="!deletion" class="m-0 text-medium-emphasis">{{ t('comments.mod.no.record') }}</p>

    <template v-else>
      <ul class="m-0 flex list-none flex-col gap-1 p-0">
        <li v-if="deletion.targetUserId">
          {{ t('comments.mod.writtenBy') }}
          <router-link v-if="authorUsername" :to="`/profile/@${authorUsername}`" class="font-semibold text-primary no-underline">
            {{ authorLabel }}
          </router-link>
          <span v-else class="font-semibold">{{ authorLabel }}</span>
        </li>
        <li>
          <template v-if="deletedByAuthor">{{ t('comments.mod.deleted.by.author') }}</template>
          <template v-else>{{ t('comments.mod.deleted.by.moderator', {name: deletion.actorName || t('comments.anonymous')}) }}</template>
          ·
          <RelativeDate :date="deletion.createdAt"/>
        </li>
        <li v-if="deletion.reason">{{ t('comments.mod.reason', {reason: deletion.reason}) }}</li>
      </ul>

      <template v-if="deletion.oldValue">
        <v-btn
            :aria-expanded="showOriginal"
            :prepend-icon="showOriginal ? 'mdi:eye-off-outline' : 'mdi:eye-outline'"
            class="mt-2"
            density="compact"
            size="x-small"
            variant="text"
            @click="showOriginal = !showOriginal"
        >
          {{ showOriginal ? t('comments.mod.hideOriginal') : t('comments.mod.showOriginal') }}
        </v-btn>
        <div v-if="showOriginal" class="mt-2 rounded-lg border border-line bg-background/40 p-3">
          <MarkdownRenderer :content="deletion.oldValue" class="text-sm" compact/>
        </div>
      </template>
    </template>
  </section>
</template>
