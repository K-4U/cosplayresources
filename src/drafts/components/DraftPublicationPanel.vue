<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import type {UnpublishOptions} from '../DraftEntity'
import {openDraftPreview} from '../loadDraftPreview'
import type {DraftSession} from '../useDraftSession'
import DraftUnpublishDialog from './DraftUnpublishDialog.vue'

const props = defineProps<{
  session: DraftSession
  /** Offer "delete draft" for an item that was never published (editors without a delete button of their own). */
  allowDeleteDraft?: boolean
  /**
   * Taking the item offline needs a reason (a moderator unpublishing somebody else's store): Unpublish then opens a
   * dialog with these reasons and an optional note, instead of the plain question, and hands both on.
   */
  unpublishReasons?: readonly string[]
  /** i18n key of the label of one reason; needed with `unpublishReasons`. */
  unpublishReasonKey?: (reason: string) => string
}>()

const emit = defineEmits<{
  unpublish: [options?: UnpublishOptions]
  discard: []
}>()

const {t} = useI18n()
const entity = props.session.entity

/** "tip" / "Tip", "store" / "Winkel": the noun the sentences about this one item use. */
const item = computed(() => t(entity.type.itemKey))

const state = computed(() => {
  if (entity.hasUnpublishedChanges.value) {
    return {
      label: t('drafts.hasChanges'),
      hint: t('drafts.hint.changes'),
      tone: 'border-warning/50 bg-warning/10',
    }
  }
  return entity.isPublished.value
      ? {label: t('drafts.published'), hint: t('drafts.hint.published'), tone: 'border-secondary/40 bg-secondary/10'}
      : {label: t('drafts.draft'), hint: t('drafts.hint.draft'), tone: 'border-warning/50 bg-warning/10'}
})

/** There is something to look at: a saved draft, or edits that autosave has not written yet. */
const canShowDraft = computed(() => entity.hasDraftRow.value || entity.isDirty.value)

const showDraft = () => openDraftPreview(entity)
</script>

<template>
  <div>
    <div :class="state.tone" class="rounded-lg border p-3">
      <p class="m-0 text-sm font-bold">{{ t('drafts.statusLabel') }}: {{ state.label }}</p>
      <p class="m-0 mt-0.5 text-xs text-medium-emphasis">{{ state.hint }}</p>
    </div>

    <div class="mt-3 flex flex-wrap gap-2 [&_.v-btn]:flex-auto">
      <v-btn v-if="canShowDraft" prepend-icon="mdi:file-eye-outline" size="small" @click="showDraft">
        {{ t('drafts.showDraft') }}
      </v-btn>

      <ConfirmDialog
          v-if="allowDeleteDraft && entity.neverPublished.value"
          :confirm-label="t('drafts.discard.draft.label')"
          :loading="entity.busy.value === 'discard'"
          :message="t('drafts.discard.draft.confirm')"
          @confirm="emit('discard')"
      >
        <template #activator="{props: activator}">
          <v-btn prepend-icon="mdi:delete-outline" size="small" v-bind="activator">{{ t('drafts.discard.draft.label') }}</v-btn>
        </template>
      </ConfirmDialog>

      <ConfirmDialog
          v-if="entity.hasUnpublishedChanges.value"
          :confirm-label="t('drafts.discard.changes.label')"
          :loading="entity.busy.value === 'discard'"
          :message="t('drafts.discard.changes.confirm')"
          @confirm="emit('discard')"
      >
        <template #activator="{props: activator}">
          <v-btn prepend-icon="mdi:undo-variant" size="small" v-bind="activator">{{ t('drafts.discard.changes.label') }}</v-btn>
        </template>
      </ConfirmDialog>

      <DraftUnpublishDialog
          v-if="entity.isPublished.value && unpublishReasons?.length && unpublishReasonKey"
          :item="item"
          :loading="entity.busy.value === 'unpublish'"
          :reason-key="unpublishReasonKey"
          :reasons="unpublishReasons"
          @confirm="emit('unpublish', $event)"
      >
        <template #activator="{props: activator}">
          <v-btn prepend-icon="mdi:eye-off-outline" size="small" v-bind="activator">{{ t('drafts.unpublish.label', {item}) }}</v-btn>
        </template>
      </DraftUnpublishDialog>

      <ConfirmDialog
          v-else-if="entity.isPublished.value"
          :confirm-label="t('drafts.unpublish.confirm.label')"
          :loading="entity.busy.value === 'unpublish'"
          :message="t('drafts.unpublish.confirm.message', {item})"
          color="warning"
          @confirm="emit('unpublish')"
      >
        <template #activator="{props: activator}">
          <v-btn prepend-icon="mdi:eye-off-outline" size="small" v-bind="activator">{{ t('drafts.unpublish.label', {item}) }}</v-btn>
        </template>
      </ConfirmDialog>
    </div>
  </div>
</template>
