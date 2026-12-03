<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import ActionsPalette from '@/components/actions/ActionsPalette.vue'
import ShortcutsCheatSheet from '@/components/actions/ShortcutsCheatSheet.vue'
import {runAction, useActionRegistry, type ResolvedAction} from '@/composables/useActionRegistry'
import {ACTIONS_DIALOG_ACTION_ID, useActionsDialog} from '@/composables/useActionsDialog'
import {trackEvent} from '@/plugins/sentry'

/**
 * The one actions dialog of the app (mounted once, in App.vue): a searchable list of what can be done on this page and
 * everywhere, or the cheat sheet of their keys. It lists whatever is registered right now (`usePageActions`).
 */
const {t} = useI18n()
const dialog = useActionsDialog()
const registry = useActionRegistry()

// Opening the dialog is an action too (it has keys), but it is pointless to offer from inside the dialog.
const paletteActions = computed(() => registry.actions.value.filter((action) => action.id !== ACTIONS_DIALOG_ACTION_ID))

function run(action: ResolvedAction) {
  // Close first: an action that opens the dialog again (the cheat sheet) then lands on its own view.
  dialog.close()
  trackEvent('action_run', {action: action.metricId, via: 'dialog'})
  runAction(action)
}
</script>

<template>
  <v-dialog v-model="dialog.isOpen.value" :aria-label="t('actions.title')" max-width="560">
    <v-card>
      <ActionsPalette v-if="dialog.view.value === 'actions'" :actions="paletteActions" @run="run"/>
      <ShortcutsCheatSheet v-else :actions="registry.actions.value" @back="dialog.openActions()"/>
    </v-card>
  </v-dialog>
</template>
