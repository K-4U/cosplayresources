import {computed, onBeforeUnmount} from 'vue'
import {useRouter} from 'vue-router'
import {useAbility} from '@casl/vue'
import {MODULES, type AppModule} from '@/modules'
import type {AppAbility} from '@/plugins/ability'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useUserPreferences} from '@/modules/users/composables/useUserPreferences'
import {useActionRegistry, type ActionDefinition} from '@/composables/useActionRegistry'
import {ACTIONS_DIALOG_ACTION_ID, useActionsDialog} from '@/composables/useActionsDialog'

/**
 * The actions that are there on every page: where to go, and the app itself. Registered once, in App.vue; everything a
 * view can do lives in `usePageActions`. Which of them a person sees follows their permissions.
 */
export function useGlobalActions() {
  const router = useRouter()
  const {can} = useAbility<AppAbility>()
  const {user, canAccessAdmin} = useAuth()
  const {toggleTheme} = useUserPreferences()
  const dialog = useActionsDialog()

  const goTo = (to: string) => () => {
    void router.push(to)
  }

  const actions = computed<ActionDefinition[]>(() => [
    {id: ACTIONS_DIALOG_ACTION_ID, group: 'app', labelKey: 'actions.open', icon: 'mdi:magnify', key: ['mod+k', '.'], run: () => dialog.openActions()},
    {id: 'app.shortcuts', group: 'app', labelKey: 'actions.shortcuts.title', keywordsKey: 'actions.keywords.shortcuts', icon: 'mdi:keyboard-outline', key: '?', run: () => dialog.openShortcuts()},

    {id: 'go.home', group: 'go', labelKey: 'common.home', icon: 'mdi:home', run: goTo('/')},
    ...(MODULES as readonly AppModule[])
      .filter((module) => module.menuItem && module.icon && module.i18nKey)
      .map((module): ActionDefinition => ({
        id: `go.${module.slug}`,
        group: 'go',
        labelKey: module.i18nKey!,
        icon: module.icon,
        permitted: () => can('read', module.key),
        run: goTo(module.menuItem!.to),
      })),
    {id: 'go.drafts', group: 'go', labelKey: 'drafts.my.menu', keywordsKey: 'actions.keywords.drafts', icon: 'mdi:file-document-edit-outline', permitted: () => !!user.value, run: goTo('/drafts')},
    {id: 'go.admin', group: 'go', labelKey: 'common.admin', icon: 'mdi:shield-account', permitted: () => canAccessAdmin.value, run: goTo('/admin')},

    {id: 'app.theme', group: 'app', labelKey: 'actions.toggleTheme', keywordsKey: 'actions.keywords.theme', icon: 'mdi:theme-light-dark', run: () => toggleTheme()},
    {id: 'app.signOut', group: 'app', labelKey: 'common.signOut', keywordsKey: 'actions.keywords.signOut', icon: 'mdi:logout', permitted: () => !!user.value, run: goTo('/logout')},
  ])

  onBeforeUnmount(useActionRegistry().register(() => actions.value))
}
