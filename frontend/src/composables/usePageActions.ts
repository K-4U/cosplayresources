import {onBeforeUnmount, toValue, type MaybeRefOrGetter} from 'vue'
import {useActionRegistry, type ActionDefinition} from '@/composables/useActionRegistry'

/** An action of the current view: always listed under "This page", so it has no group of its own. */
export type PageActionDefinition = Omit<ActionDefinition, 'group'>

/**
 * Registers what a person can do on this view: it shows up in the actions dialog and its keys work, for as long as the
 * view is mounted. Pass a getter (`() => [...]`) when the list depends on state; every function in an action
 * (`permitted`, `enabled`, `labelKey`) is read again whenever that state changes.
 *
 * ```ts
 * usePageActions([
 *   {id: 'item.edit', labelKey: 'actions.edit', icon: 'mdi:pencil', key: 'e', permitted: () => canEdit.value, run: () => router.push(editPath)},
 * ])
 * ```
 */
export function usePageActions(actions: MaybeRefOrGetter<PageActionDefinition[]>) {
  const unregister = useActionRegistry().register(() => toValue(actions).map((action) => ({...action, group: 'page' as const})))
  onBeforeUnmount(unregister)
}
