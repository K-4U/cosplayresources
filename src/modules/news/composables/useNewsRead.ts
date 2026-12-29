import {useRecordItemView} from '@/modules/metrics/composables/useRecordItemView'
import {useSeenNews} from '@/modules/news/composables/useSeenNews'

/** For news read on the list page itself: counts the view and clears the "new" badge, once per item per page visit. */
export function useNewsRead() {
  const recordItemView = useRecordItemView()
  const {markSeen} = useSeenNews()
  const readIds = new Set<string>()

  return function markRead(id: string) {
    if (readIds.has(id)) return
    readIds.add(id)
    recordItemView('NewsItem', id)
    markSeen(id)
  }
}
