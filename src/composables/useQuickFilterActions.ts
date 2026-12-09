import {toValue, type MaybeRefOrGetter, type Ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {usePageActions} from '@/composables/usePageActions'

/**
 * `F` and `M` on a list page: switch its "My favourites" and "My <items>" quick filters on and off (the checkboxes of the
 * filter panel, as actions). Only for signed-in people, like the checkboxes. The labels name the filter, so they read
 * "Filter: My Favourites" / "Remove filter: My Favourites".
 */
export function useQuickFilterActions(options: {
  quickFilters: { selected: Ref<ReadonlySet<string>>; toggle: (value: string) => void }
  signedIn: MaybeRefOrGetter<boolean>
  /** i18n keys of the labels of the two quick filters (the ones the panel shows). */
  labelKeys: { favourites: string; mine: string }
}) {
  const {t} = useI18n()
  const {quickFilters, labelKeys} = options
  const filterAction = (value: 'favourites' | 'mine', key: string, icon: string) => ({
    id: `list.${value}`,
    labelKey: () => (quickFilters.selected.value.has(value) ? 'actions.filter.off' : 'actions.filter.on'),
    labelParams: () => ({filter: t(labelKeys[value])}),
    icon,
    key,
    permitted: () => toValue(options.signedIn),
    run: () => quickFilters.toggle(value),
  })

  usePageActions(() => [
    filterAction('favourites', 'f', 'mdi:heart'),
    filterAction('mine', 'm', 'mdi:account'),
  ])
}
