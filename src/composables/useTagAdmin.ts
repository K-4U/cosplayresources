import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'

export type TagModelName = 'StoreTag' | 'TipTag'
export type TagUsage = Pick<Schema['TagUsage']['type'], 'items' | 'materials'>

/** The Admin operations that reach everything a tag is on: what uses it, merging it into another tag, deleting it. */
export function useTagAdmin(model: () => TagModelName) {
  const client = useData()
  const {t} = useI18n()

  async function answer(request: Promise<{ data?: TagUsage | null; errors?: readonly { message: string }[] }>): Promise<TagUsage> {
    const {data, errors} = await request
    if (errors?.length || !data) throw new Error(errors?.[0]?.message ?? 'No answer')
    return data
  }

  const loadUsage = (tagId: string) => answer(client.queries.tagUsage({model: model(), tagId}))
  const mergeTags = (tagId: string, targetId: string) => answer(client.mutations.mergeTags({model: model(), tagId, targetId}))
  const deleteTag = (tagId: string) => answer(client.mutations.deleteTag({model: model(), tagId}))

  /** "12 tips", "3 stores and 2 materials". */
  function usageLabel({items, materials}: TagUsage): string {
    const count = t(model() === 'TipTag' ? 'admin.content.usage.tips' : 'admin.content.usage.stores', items)
    return materials ? t('admin.content.usage.withMaterials', {items: count, materials: t('admin.content.usage.materials', materials)}) : count
  }

  return {loadUsage, mergeTags, deleteTag, usageLabel}
}
