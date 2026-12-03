import type {Ref} from 'vue'
import {usePageActions} from '@/composables/usePageActions'

/**
 * `/` (and the actions dialog) takes the person to the page's search field: the same action on every page that has one
 * outside `FilterableResourceLayout`, which does it for its own. `field` is the template ref of the text field.
 */
export function useSearchFieldAction(field: Readonly<Ref<{ focus?: () => void } | null>>) {
  usePageActions(() => [
    {id: 'list.search', labelKey: 'actions.focusSearch', icon: 'mdi:magnify', key: '/', run: () => field.value?.focus?.()},
  ])
}
