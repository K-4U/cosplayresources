import {ref} from 'vue'
import {trackEvent} from '@/plugins/sentry'

/** The action that opens the dialog; the key handler closes the dialog again when its key is pressed. */
export const ACTIONS_DIALOG_ACTION_ID = 'app.actions'

/** What opened it: the app-bar button, or an action (so also its key). */
export type ActionsDialogVia = 'button' | 'action'

/** What the dialog shows: the searchable list of actions, or the cheat sheet of their keys. */
export type ActionsDialogView = 'actions' | 'shortcuts'

// Module-level, like the registry: the one dialog mounted in App.vue and everything that opens it share this state.
const isOpen = ref(false)
const view = ref<ActionsDialogView>('actions')

function open(next: ActionsDialogView, via: ActionsDialogVia) {
  if (!isOpen.value) trackEvent('actions_dialog_opened', {view: next, via})
  view.value = next
  isOpen.value = true
}

/** Opens and closes the shared actions dialog. */
export function useActionsDialog() {
  return {
    isOpen,
    view,
    openActions: (via: ActionsDialogVia = 'action') => open('actions', via),
    openShortcuts: (via: ActionsDialogVia = 'action') => open('shortcuts', via),
    close: () => {
      isOpen.value = false
    },
  }
}
