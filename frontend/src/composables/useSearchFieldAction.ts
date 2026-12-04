import type {Ref} from 'vue'
import {usePageActions} from '@/composables/usePageActions'

/**
 * `/` (and the actions dialog) takes the person to the page's search field: the same action on every page that has one
 * outside `FilterableResourceLayout`, which does it for its own. `field` is the template ref of the text field;
 * `labelKey` names the action in the dialog (a page whose field is not a list filter says so).
 */
export function useSearchFieldAction(field: Readonly<Ref<{ focus?: () => void } | null>>, labelKey = 'actions.focusSearch') {
  usePageActions(() => [
    {id: 'list.search', labelKey, icon: 'mdi:magnify', key: '/', run: () => field.value?.focus?.()},
  ])
}
