<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import type {DraftSession} from '../useDraftSession'

const props = defineProps<{
  session: DraftSession
  /** Where visitors see the published version. */
  viewPath: string
}>()

const emit = defineEmits<{ discard: [] }>()

const {t} = useI18n()

const entity = props.session.entity

/** Unpublished (taken back to a draft) but with a draft being edited: nothing is published to compare the changes with. */
const unpublished = computed(() => !!entity.live.value && !entity.isPublished.value && !entity.neverPublished.value)
const visible = computed(() => entity.hasUnpublishedChanges.value || (unpublished.value && (entity.hasDraftRow.value || entity.isDirty.value)))
</script>

<template>
  <!-- Edit page of a published item that has a draft: says which version is being edited. -->
  <div
      v-if="visible"
      class="paper mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-dashed border-warning/55! bg-warning/6 p-4"
      role="status"
  >
    <p class="m-0 min-w-0 flex-1 text-sm">
      <strong>{{ unpublished ? t('drafts.notice.unpublished') : t('drafts.notice.title') }}</strong>
      <template v-if="session.savedAtTime.value">{{ ' ' }}{{ t('drafts.notice.savedAt', {time: session.savedAtTime.value}) }}</template>
    </p>
    <v-btn v-if="!unpublished" :to="viewPath" prepend-icon="mdi:eye-outline" size="small" variant="text">{{ t('drafts.viewPublished') }}</v-btn>
    <!-- Throwing the draft away cannot be undone, so it asks first, like the button in the publication card. -->
    <ConfirmDialog
        :confirm-label="t('drafts.discard.changes.label')"
        :loading="session.entity.busy.value === 'discard'"
        :message="t('drafts.discard.changes.confirm')"
        @confirm="emit('discard')"
    >
      <template #activator="{props: activator}">
        <v-btn prepend-icon="mdi:undo-variant" size="small" v-bind="activator">{{ t('drafts.discard.changes.label') }}</v-btn>
      </template>
    </ConfirmDialog>
  </div>
</template>
