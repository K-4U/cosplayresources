import {computed, onBeforeUnmount} from 'vue'
import {useRouter} from 'vue-router'
import {useAbility} from '@casl/vue'
import {getEnabledModules, type AppModule} from '@/modules'
import type {AppAbility} from '@/plugins/ability'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useUserPreferences} from '@/modules/users/composables/useUserPreferences'
import {useActionRegistry, type ActionDefinition} from '@/composables/useActionRegistry'
import {ACTIONS_DIALOG_ACTION_ID, useActionsDialog} from '@/composables/useActionsDialog'
import {openSiteSearch} from '@/composables/useSiteSearch'
import {usePrivacySettings} from '@/composables/usePrivacySettings'

/**
 * The actions that are there on every page: where to go, and the app itself. Registered once, in App.vue; everything a
 * view can do lives in `usePageActions`. Which of them a person sees follows their permissions.
 */
export function useGlobalActions() {
  const router = useRouter()
  const {can} = useAbility<AppAbility>()
  const {user, profile, canAccessAdmin} = useAuth()
  const {toggleTheme} = useUserPreferences()
  const dialog = useActionsDialog()
  const privacySettings = usePrivacySettings()

  const goTo = (to: string) => () => {
    void router.push(to)
  }

  /** A module's own list (its `menuItem`), then its `goTo` entries: inset ones directly under it, the others after it. */
  function moduleGoTos(module: AppModule): ActionDefinition[] {
    const own: ActionDefinition[] = module.menuItem && module.icon && module.i18nKey
      ? [{id: `go.${module.slug}`, group: 'go', labelKey: module.i18nKey, icon: module.icon, permitted: () => can('read', module.key), run: goTo(module.menuItem.to)}]
      : []
    const entries = (module.goTo ?? []).map((entry): ActionDefinition => {
      const target = () => (typeof entry.to === 'string' ? entry.to : entry.to({username: profile.value?.username ?? null}))
      return {
        id: `go.${module.slug}.${entry.id}`,
        group: 'go',
        parentId: entry.inset && own.length > 0 ? own[0]!.id : undefined,
        labelKey: entry.labelKey,
        icon: entry.icon,
        permitted: () => (!entry.signedIn || !!user.value) && (!entry.inset || can('read', module.key)) && target() !== null,
        run: () => {
          const to = target()
          if (to) void router.push(to)
        },
      }
    })
    // Inset entries must sit directly under the module's own action, whatever order they were declared in.
    return [...own, ...entries.filter((entry) => entry.parentId), ...entries.filter((entry) => !entry.parentId)]
  }

  const actions = computed<ActionDefinition[]>(() => [
    {id: ACTIONS_DIALOG_ACTION_ID, group: 'app', labelKey: 'actions.open.label', icon: 'mdi:magnify', key: ['mod+k', '.'], run: () => dialog.openActions()},
    // `/` is the list filter on a list page (its own page action wins there); everywhere else it is the site search.
    {id: 'app.search', group: 'app', labelKey: 'search.action', keywordsKey: 'actions.keywords.search', icon: 'mdi:text-search', key: '/', run: () => openSiteSearch(router)},
    {id: 'app.shortcuts', group: 'app', labelKey: 'actions.shortcuts.title', keywordsKey: 'actions.keywords.shortcuts', icon: 'mdi:keyboard-outline', key: '?', run: () => dialog.openShortcuts()},

    {id: 'go.home', group: 'go', labelKey: 'common.home', icon: 'mdi:home', run: goTo('/')},
    // What each module says about itself: its own list, and right under it (inset) its other ways in.
    ...getEnabledModules().flatMap(moduleGoTos),
    {id: 'go.drafts', group: 'go', labelKey: 'drafts.my.menu', keywordsKey: 'actions.keywords.drafts', icon: 'mdi:file-document-edit-outline', permitted: () => !!user.value, run: goTo('/drafts')},
    {id: 'go.admin', group: 'go', labelKey: 'common.admin', icon: 'mdi:shield-account', permitted: () => canAccessAdmin.value, run: goTo('/admin')},

    {id: 'app.privacySettings', group: 'app', labelKey: 'actions.privacy.settings', icon: 'mdi:shield-check-outline', run: () => privacySettings.open()},
    {id: 'go.privacy', group: 'go', labelKey: 'actions.privacy.statement', icon: 'mdi:file-document-outline', run: goTo('/privacy')},
    {id: 'go.terms', group: 'go', labelKey: 'actions.terms', icon: 'mdi:gavel', run: goTo('/terms')},

    {id: 'app.theme', group: 'app', labelKey: 'actions.toggleTheme', keywordsKey: 'actions.keywords.theme', icon: 'mdi:theme-light-dark', run: () => toggleTheme()},
    {id: 'app.signOut', group: 'app', labelKey: 'common.sign.out', keywordsKey: 'actions.keywords.signOut', icon: 'mdi:logout', permitted: () => !!user.value, run: () => void router.push({path: '/logout', query: {redirect: router.currentRoute.value.fullPath}})},
  ])

  onBeforeUnmount(useActionRegistry().register(() => actions.value))
}
