import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'

/** Where a comment was left: a link straight to the comment and the title of the page it is on. */
export interface CommentParent {
  to: string
  title: string
}

export function useCommentParents() {
  const {t} = useI18n()
  const client = useData()

  function getRecord(model: any, id: string) {
    return model.get({id}).catch((err: unknown) => {
      captureHandledError(err, {context: 'useCommentParents.fetchRecord'})
      return null
    })
  }

  /** Looks up the store, tip or news item of each comment, once per page. Comments without a parent are left out. */
  async function loadCommentParents(comments: Schema['Comment']['type'][]) {
    const lookups = new Map<string, Promise<{ data?: { name?: string; title?: string } } | null>>()
    const parents: Record<string, CommentParent> = {}

    await Promise.all(comments.map(async (comment) => {
      const {storeId, tipId, newsItemId} = comment as any
      const parent = storeId ? {model: 'Store', id: storeId, path: 'stores', fallback: 'home.dashboard.contentType.store'}
          : tipId ? {model: 'Tip', id: tipId, path: 'tips', fallback: 'home.dashboard.contentType.tip'}
              : newsItemId ? {model: 'NewsItem', id: newsItemId, path: 'news', fallback: 'home.dashboard.contentType.news'}
                  : null
      if (!parent) return

      const page = `/${parent.path}/${parent.id}`
      if (!lookups.has(page)) lookups.set(page, getRecord((client.models as any)[parent.model], parent.id))
      const record = (await lookups.get(page))?.data

      parents[comment.id] = {to: `${page}#comment-${comment.id}`, title: record?.name ?? record?.title ?? t(parent.fallback)}
    }))

    return parents
  }

  return {loadCommentParents}
}
