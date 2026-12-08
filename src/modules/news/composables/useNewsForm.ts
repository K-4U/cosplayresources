import {computed, watch} from 'vue'
import {useForm} from 'vee-validate'
import {useDraftDeps} from '@/drafts/useDraftDeps'
import {useDraftActions} from '@/drafts/useDraftActions'
import {newsImageKey} from '@amplify/modules/generic/shared/member-keys'
import {useDraftImageUpload} from '@/drafts/useDraftImageUpload'
import {useDraftSession} from '@/drafts/useDraftSession'
import {validateOnceFlagged} from '@/utils/formValidation'
import {NewsDraft} from '../drafts/NewsDraft'
import type {NewsPayload} from '../drafts/newsDraftType'

/**
 * Form state of the news admin form. Persistence is a `NewsDraft` (autosave into a private Draft row, Publish copies
 * it onto the live news item); this composable binds it to the form fields and the page's actions.
 */
export function useNewsForm() {
  const entity = new NewsDraft(useDraftDeps())
  const session = useDraftSession(entity)
  const handleImageUpload = useDraftImageUpload(entity, newsImageKey)

  // The rules come from the entity (`NewsDraft.publishSchema`), the one place they are written.
  const schema = computed(() => entity.publishSchema())

  const {defineField, errors, resetForm, validate} = useForm<NewsPayload>({
    validationSchema: schema,
    initialValues: {title: '', summary: '', content: ''},
  })

  const [title] = defineField('title', validateOnceFlagged)
  const [summary] = defineField('summary')
  const [content] = defineField('content', validateOnceFlagged)

  /** One message for the whole form, shown while the title or the content is missing. */
  const validationError = computed(() => errors.value.title ?? errors.value.content ?? '')

  let applying = false
  const gather = (): NewsPayload => ({title: title.value, summary: summary.value, content: content.value})

  // Form edits flow into the draft; the draft's own autosave watcher takes it from there.
  watch(gather, values => {
    if (!applying && entity.phase.value === 'ready') entity.payload.value = values
  }, {deep: true, flush: 'sync'})

  function applyPayload() {
    applying = true
    try {
      resetForm({values: {...entity.payload.value}})
    } finally {
      applying = false
    }
  }

  /** Opens a new item (`null`) or an existing one by id; the draft, when there is one, wins over the live item. */
  async function open(id: string | null) {
    const result = await entity.load(id)
    if (result === 'ready') applyPayload()
    return result
  }

  // Publish, Save draft, Unpublish and Discard are shared with every other draftable editor.
  const {publish, saveDraft, unpublish, discardChanges} = useDraftActions({
    session,
    applyPayload,
    listPath: '/admin/news',
    context: 'useNewsForm',
    validate: async () => (await validate()).valid,
  })

  return {
    entity, session, title, summary, content, validationError,
    open, publish, saveDraft, unpublish, discardChanges, handleImageUpload,
  }
}
