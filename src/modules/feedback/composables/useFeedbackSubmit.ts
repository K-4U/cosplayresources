import {ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {captureHandledError} from '@/plugins/sentry'
import {useToastStore} from '@/stores/toast'
import type {FeedbackOutcome} from '../feedbackOutcome'
import type {FeedbackTarget} from '../types'
import {useFeedbackErrorText, useFeedbackText} from './useFeedbackText'

/** Where focus goes back to when the dialog that was opened from a menu closes: the Report / Suggest buttons of the facts card. */
export const FEEDBACK_OPENER_FALLBACK = '[data-feedback-actions] button'

/**
 * What every form and button of the reports and suggestions has in common: one call at a time, a busy flag, a sentence
 * for what the server refused (shown inline, in the person's language) and a toast when it worked. A thrown error is
 * already reported by the data gateway; the person still gets the plain "something went wrong".
 * `target` picks the module's own words for the refusals.
 */
export function useFeedbackSubmit(target: () => FeedbackTarget) {
    useI18n()
    const toast = useToastStore()
    const {ft} = useFeedbackText(target)
    const errorText = useFeedbackErrorText(target)
    const busy = ref(false)
    const error = ref('')

    /** Runs `action`; true when it was accepted. `success` is the toast text (none: no toast). */
    async function run(action: () => Promise<FeedbackOutcome>, success?: string): Promise<boolean> {
        if (busy.value) return false
        busy.value = true
        error.value = ''
        try {
            const outcome = await action()
            if (!outcome.ok) {
                error.value = errorText(outcome)
                return false
            }
            if (success) toast.success(success)
            return true
        } catch (caught) {
            captureHandledError(caught, {context: 'useFeedbackSubmit.run'})
            error.value = ft('errors.FAILED')
            return false
        } finally {
            busy.value = false
        }
    }

    const clearError = () => {
        error.value = ''
    }

    return {busy, error, run, clearError}
}
