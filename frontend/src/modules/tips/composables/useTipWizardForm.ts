import {computed, type Ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {toTypedSchema} from '@vee-validate/zod'
import {useForm} from 'vee-validate'
import {z} from 'zod'
import {createTipFieldSchemas, isEmptyOtherWarning} from '../utils/tipFormSchema'
import {validateOnceFlagged} from '@/utils/formValidation'

export interface WizardData {
  title: string
  tagIds: string[]
  skillLevel: number | null
  timeRequired: string | null
  budgetImpact: string | null
  safetyWarnings: string[]
  requiredMaterials: string[]
}

/** The field each step validates; steps without an entry (materials, summary) accept anything. */
const STEP_FIELDS: Partial<Record<number, keyof WizardData>> = {
  1: 'title',
  2: 'tagIds',
  3: 'skillLevel',
  4: 'timeRequired',
  5: 'budgetImpact',
  6: 'safetyWarnings',
}

/** Wizard answers plus one zod schema per step, so "Next" only validates what the current step asks. */
export function useTipWizardForm(step: Ref<number>) {
  const {t} = useI18n()

  const stepSchemas = computed(() => {
    const fields = createTipFieldSchemas(t)
    const shapes: Record<number, z.ZodRawShape> = {
      1: {title: fields.title},
      2: {tagIds: fields.tagIds},
      3: {skillLevel: fields.skillLevel},
      4: {timeRequired: fields.timeRequired},
      5: {budgetImpact: fields.budgetImpact},
      6: {safetyWarnings: fields.safetyWarnings},
    }
    return toTypedSchema(z.object(shapes[step.value] ?? {}))
  })

  const {defineField, errors, validate, values} = useForm<WizardData>({
    validationSchema: stepSchemas,
    initialValues: {
      title: '',
      tagIds: [],
      skillLevel: null,
      timeRequired: null,
      budgetImpact: null,
      safetyWarnings: [],
      requiredMaterials: [],
    },
  })

  const [title] = defineField('title', validateOnceFlagged)
  const [tagIds] = defineField('tagIds', validateOnceFlagged)
  const [skillLevel] = defineField('skillLevel', validateOnceFlagged)
  const [timeRequired] = defineField('timeRequired', validateOnceFlagged)
  const [budgetImpact] = defineField('budgetImpact', validateOnceFlagged)
  const [safetyWarnings] = defineField('safetyWarnings', validateOnceFlagged)
  const [requiredMaterials] = defineField('requiredMaterials')

  /** Message for the current step; vee-validate only fills it after the field was validated once. */
  const stepError = computed(() => {
    const field = STEP_FIELDS[step.value]
    return (field && errors.value[field]) || ''
  })

  function collectData(): WizardData {
    return {
      title: values.title.trim(),
      tagIds: values.tagIds,
      skillLevel: values.skillLevel,
      timeRequired: values.timeRequired,
      budgetImpact: values.budgetImpact,
      safetyWarnings: values.safetyWarnings.filter(warning => !isEmptyOtherWarning(warning)),
      requiredMaterials: values.requiredMaterials,
    }
  }

  return {
    title, tagIds, skillLevel, timeRequired, budgetImpact, safetyWarnings, requiredMaterials,
    stepError,
    validate,
    collectData,
  }
}
