import type {Ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'
import {useToastStore} from '@/stores/toast'
import {slugify} from '@/utils/slugify'

/** Creates a tag that doesn't exist yet, adds it to the loaded `tags` and selects it in `tagIds`. */
export function useCreateTag<T extends { id: string }>(model: 'StoreTag' | 'TipTag', tags: Ref<T[]>, tagIds: Ref<string[]>) {
  const {t} = useI18n()
  const client = useData()
  const toast = useToastStore()

  async function createTag(name: string) {
    try {
      const {data} = await (client.models as any)[model].create({name, slug: slugify(name)}, {authMode: 'userPool'}) as { data: T | null }
      if (!data) throw new Error(t('common.tagCreateFailed'))
      tags.value = [...tags.value, data]
      tagIds.value = [...tagIds.value, data.id]
    } catch (err) {
      captureHandledError(err, {context: `useCreateTag.${model}`})
      console.error(err)
      toast.error(t('common.tagCreateFailed'))
    }
  }

  return {createTag}
}
