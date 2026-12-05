import {defineComponent} from 'vue'
import {DECLINE_REASONS} from './core'
import type {FeedbackTarget} from './types'

/** Renders nothing: a reports-only module has no suggested edits, so these two slots are never drawn. */
const NoSuggestions = defineComponent({name: 'FeedbackNoSuggestions', render: () => null})

/**
 * The parts of a `FeedbackTarget` that only suggested edits use, filled in for a module that takes reports ONLY (tips,
 * comments): no fields, so the queue has no "suggested edit" kind and the suggest dialog is never offered. Spread it into
 * the module's target; the matching Lambda adapter has `suggestible: {}`.
 */
export const REPORTS_ONLY = {
    declineReasons: DECLINE_REASONS,
    fields: {},
    fieldIcons: {},
    valueOf: () => null,
    cleanValue: () => undefined,
    components: {FieldInput: NoSuggestions, Diff: NoSuggestions},
} satisfies Pick<FeedbackTarget, 'declineReasons' | 'fields' | 'fieldIcons' | 'valueOf' | 'cleanValue' | 'components'>
