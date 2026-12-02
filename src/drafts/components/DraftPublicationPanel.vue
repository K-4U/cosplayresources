<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import {DRAFT_PREVIEW_QUERY} from '../loadDraftPreview'
import type {DraftSession} from '../useDraftSession'

const props = defineProps<{
  session: DraftSession
  /** Offer "delete draft" for an item that was never published (editors without a delete button of their own). */
  allowDeleteDraft?: boolean
}>()

const emit = defineEmits<{
  unpublish: []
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
      hint: t('drafts.hintChanges'),
      tone: 'border-warning/50 bg-warning/10',
    }
  }
  return entity.isPublished.value
      ? {label: t('drafts.published'), hint: t('drafts.hintPublished'), tone: 'border-secondary/40 bg-secondary/10'}
      : {label: t('drafts.draft'), hint: t('drafts.hintDraft'), tone: 'border-warning/50 bg-warning/10'}
})

/** There is something to look at: a saved draft, or edits that autosave has not written yet. */
const canShowDraft = computed(() => entity.hasDraftRow.value || entity.isDirty.value)

/** Opens the item with the draft applied in a new tab, so the editor stays as it is. Saves first, so the tab sees it. */
async function showDraft() {
  if (!(await entity.saveDraft())) return
  window.open(`${entity.type.viewPath(entity.entityId.value)}?${DRAFT_PREVIEW_QUERY}=1`, '_blank', 'noopener')
}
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
          v-if="allowDeleteDraft && !entity.live.value"
          :confirm-label="t('drafts.discardDraft')"
          :loading="entity.busy.value === 'discard'"
          :message="t('drafts.discardDraftConfirm')"
          @confirm="emit('discard')"
      >
        <template #activator="{props: activator}">
          <v-btn prepend-icon="mdi:delete-outline" size="small" v-bind="activator">{{ t('drafts.discardDraft') }}</v-btn>
        </template>
      </ConfirmDialog>

      <ConfirmDialog
          v-if="entity.hasUnpublishedChanges.value"
          :confirm-label="t('drafts.discardChanges')"
          :loading="entity.busy.value === 'discard'"
          :message="t('drafts.discardChangesConfirm')"
          @confirm="emit('discard')"
      >
        <template #activator="{props: activator}">
          <v-btn prepend-icon="mdi:undo-variant" size="small" v-bind="activator">{{ t('drafts.discardChanges') }}</v-btn>
        </template>
      </ConfirmDialog>

      <ConfirmDialog
          v-if="entity.isPublished.value"
          :confirm-label="t('drafts.unpublishConfirmLabel')"
          :loading="entity.busy.value === 'unpublish'"
          :message="t('drafts.unpublishConfirm', {item})"
          color="warning"
          @confirm="emit('unpublish')"
      >
        <template #activator="{props: activator}">
          <v-btn prepend-icon="mdi:eye-off-outline" size="small" v-bind="activator">{{ t('drafts.unpublish', {item}) }}</v-btn>
        </template>
      </ConfirmDialog>
    </div>
  </div>
</template>
