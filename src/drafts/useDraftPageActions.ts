import {computed, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {usePageActions} from '@/composables/usePageActions'
import {useActionConfirm} from '@/composables/useActionConfirm'
import {openDraftPreview} from './loadDraftPreview'
import type {DraftSession} from './useDraftSession'

export interface DraftPageActionsOptions {
  session: DraftSession
  /** Writes the draft now and stays on the page (the explicit "Save draft" button also leaves; the key must not). */
  saveDraft: () => unknown
  /** Validates and publishes; where to go afterwards is the editor's own business. */
  publish: () => unknown
  unpublish: () => unknown
  discard: () => unknown
  back: () => unknown
  /** The editor is not on screen yet (an add page that still shows its wizard): none of its actions is on offer. */
  available?: () => boolean
  /**
   * Unpublishing asks for a reason (a moderator taking somebody else's store offline): that needs the dialog of the
   * Publication card, so the key and the dialog entry are greyed out with a reason instead of acting without one.
   */
  unpublishNeedsReason?: () => boolean
}

/**
 * What a person can do on a draft editor, as page actions: Save draft (Ctrl/Cmd+S, also while typing), Publish (`P`, after
 * a confirm step), Unpublish, Discard and Back. The same rules as the buttons next to the form (`DraftActions`,
 * `DraftPublicationPanel`), so the dialog and the keys never offer what the page does not.
 */
export function useDraftPageActions({session, saveDraft, publish, unpublish, discard, back, available = () => true, unpublishNeedsReason = () => false}: DraftPageActionsOptions) {
  const {t} = useI18n()
  const confirm = useActionConfirm()
  const entity = session.entity
  const item = computed(() => t(entity.type.itemKey))

  const publishing = ref(false)
  const idle = () => entity.phase.value === 'ready' && entity.busy.value === null && !publishing.value
  const canPublish = computed(() => available() && idle() && entity.canPublish.value && entity.saveState.value !== 'error')

  function requestPublish() {
    if (!canPublish.value) return
    confirm.ask({
      message: entity.isPublished.value ? t('actions.publish.changesConfirm') : t('actions.publish.confirm', {item: item.value}),
      confirmLabel: entity.isPublished.value ? t('drafts.publish.changes') : t('drafts.publish.label'),
      confirmIcon: 'mdi:publish',
      color: 'primary',
      focusConfirm: true,
      async onConfirm() {
        if (!canPublish.value) return
        publishing.value = true
        try {
          await publish()
        } finally {
          publishing.value = false
        }
      },
    })
  }

  usePageActions(() => [
    {
      id: 'draft.save',
      labelKey: 'drafts.save.draft',
      icon: 'mdi:content-save-outline',
      key: 'mod+s',
      claimKeyWhenDisabled: true,
      permitted: available,
      enabled: idle,
      disabledReasonKey: 'actions.reasons.busy',
      run: saveDraft,
    },
    {
      id: 'draft.show',
      labelKey: 'drafts.showDraft',
      icon: 'mdi:file-eye-outline',
      // Something to look at: a saved draft, or edits autosave has not written yet (the same rule as the button).
      permitted: () => available() && (entity.hasDraftRow.value || entity.isDirty.value),
      enabled: idle,
      disabledReasonKey: 'actions.reasons.busy',
      run: () => openDraftPreview(entity),
    },
    {
      id: 'draft.publish',
      labelKey: () => (entity.isPublished.value ? 'drafts.publish.changes' : 'drafts.publish.label'),
      icon: 'mdi:publish',
      key: 'p',
      permitted: available,
      enabled: () => canPublish.value,
      disabledReasonKey: () => {
        if (entity.saveState.value === 'error') return 'actions.reasons.saveFailed'
        return entity.canPublish.value ? 'actions.reasons.busy' : 'actions.reasons.noChanges'
      },
      run: requestPublish,
    },
    {
      id: 'draft.unpublish',
      labelKey: 'actions.unpublish',
      icon: 'mdi:eye-off-outline',
      permitted: () => available() && entity.isPublished.value,
      enabled: () => idle() && !unpublishNeedsReason(),
      disabledReasonKey: () => (unpublishNeedsReason() ? 'actions.reasons.unpublishNeedsReason' : 'actions.reasons.busy'),
      run: () => confirm.ask({
        message: t('drafts.unpublish.confirm.message', {item: item.value}),
        confirmLabel: t('drafts.unpublish.confirm.label'),
        confirmIcon: 'mdi:eye-off-outline',
        color: 'warning',
        onConfirm: unpublish,
      }),
    },
    {
      id: 'draft.discardChanges',
      labelKey: 'drafts.discard.changes.label',
      icon: 'mdi:undo-variant',
      permitted: () => available() && entity.hasUnpublishedChanges.value,
      enabled: idle,
      disabledReasonKey: 'actions.reasons.busy',
      run: () => confirm.ask({
        message: t('drafts.discard.changes.confirm'),
        confirmLabel: t('drafts.discard.changes.label'),
        confirmIcon: 'mdi:undo-variant',
        onConfirm: discard,
      }),
    },
    {
      id: 'draft.discardDraft',
      labelKey: 'drafts.discard.draft.label',
      icon: 'mdi:delete-outline',
      permitted: () => available() && entity.neverPublished.value,
      enabled: idle,
      disabledReasonKey: 'actions.reasons.busy',
      run: () => confirm.ask({
        message: t('drafts.discard.draft.confirm'),
        confirmLabel: t('drafts.discard.draft.label'),
        onConfirm: discard,
      }),
    },
    {id: 'draft.back', labelKey: 'common.back', icon: 'mdi:arrow-left', run: back},
  ])

  return {requestPublish, canPublish, publishing}
}
