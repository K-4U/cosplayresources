import {onBeforeUnmount, onMounted} from 'vue'
import {useActionConfirm} from '@/composables/useActionConfirm'
import {useActionRegistry} from '@/composables/useActionRegistry'
import {ACTIONS_DIALOG_ACTION_ID, useActionsDialog} from '@/composables/useActionsDialog'
import {trackEvent} from '@/plugins/sentry'

/**
 * The one keydown listener of the app: it runs the action a key stands for (see `useActionRegistry.dispatchKey`).
 * Mount it once, in App.vue. While the actions dialog is open the keys belong to the dialog, except the one that
 * opened it, which closes it again; while a confirm question is open they belong to the question.
 */
export function useActionShortcuts() {
  const registry = useActionRegistry()
  const dialog = useActionsDialog()
  const confirm = useActionConfirm()

  function onKeydown(event: KeyboardEvent) {
    // A question is waiting for its answer (Enter / Escape): nothing else is triggered meanwhile.
    if (confirm.request.value) return
    if (dialog.isOpen.value) {
      if (registry.actionForEvent(event)?.id !== ACTIONS_DIALOG_ACTION_ID) return
      event.preventDefault()
      dialog.close()
      return
    }
    const action = registry.dispatchKey(event)
    if (action) trackEvent('shortcut_used', {shortcut: action.metricId})
  }

  onMounted(() => window.addEventListener('keydown', onKeydown))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
}
