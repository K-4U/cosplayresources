import type {ComposerTranslation} from 'vue-i18n'
import {z} from 'zod'
import {OTHER_WARNING_PREFIX} from './safetyWarnings'

const TITLE_MIN_LENGTH = 3

/** "Other" with no text is not a warning: it blocks validation and is dropped from what gets saved. */
export const isEmptyOtherWarning = (warning: string) => warning.startsWith(OTHER_WARNING_PREFIX) && !warning.slice(OTHER_WARNING_PREFIX.length).trim()

/** The rules the tip wizard and the tip editor have in common, one zod type per field. */
export function createTipFieldSchemas(t: ComposerTranslation) {
  const required = (key: string) => ({required_error: t(key), invalid_type_error: t(key)})
  return {
    title: z.string().trim().min(TITLE_MIN_LENGTH, t('tips.wizard.errorStep1', {min: TITLE_MIN_LENGTH})),
    tagIds: z.array(z.string()).min(1, t('tips.wizard.errorStep2')),
    skillLevel: z.number(required('tips.wizard.errorStep3')),
    timeRequired: z.string(required('tips.wizard.errorStep4')),
    budgetImpact: z.string(required('tips.wizard.errorStep5')),
    safetyWarnings: z.array(z.string()).refine(warnings => !warnings.some(isEmptyOtherWarning), t('tips.safetyOtherRequired')),
  }
}
