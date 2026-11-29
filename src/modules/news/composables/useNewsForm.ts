import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {toTypedSchema} from '@vee-validate/zod'
import {useForm} from 'vee-validate'
import {z} from 'zod'
import type {Schema} from '@amplify/data/resource'
import {validateOnceFlagged} from '@/utils/formValidation'

/** What the form hands over on submit: trimmed, with a title and content. */
export interface NewsFormValues {
  title: string
  summary: string
  content: string
  published: boolean
}

/** Form state of the news admin form: empty for a new item, prefilled from `item` when editing. */
export function useNewsForm(item?: Schema['NewsItem']['type'] | null) {
  const {t} = useI18n()

  const schema = computed(() => {
    const required = t('news.validationRequired')
    return toTypedSchema(z.object({
      title: z.string().trim().min(1, required),
      summary: z.string().trim(),
      content: z.string().trim().min(1, required),
      published: z.boolean(),
    }))
  })

  const {defineField, errors, handleSubmit} = useForm<NewsFormValues>({
    validationSchema: schema,
    initialValues: {
      title: item?.title ?? '',
      summary: item?.summary ?? '',
      content: item?.content ?? '',
      published: item?.published ?? false,
    },
  })

  const [title] = defineField('title', validateOnceFlagged)
  const [summary] = defineField('summary')
  const [content] = defineField('content', validateOnceFlagged)
  const [published] = defineField('published')

  /** One message for the whole form, shown while the title or the content is missing. */
  const validationError = computed(() => errors.value.title ?? errors.value.content ?? '')

  return {title, summary, content, published, validationError, handleSubmit}
}
