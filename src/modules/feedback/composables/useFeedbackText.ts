import {useI18n} from 'vue-i18n'
import type {FeedbackOutcome} from '../feedbackOutcome'
import {getFeedbackTarget} from '../registry'
import type {FeedbackTarget} from '../types'

/**
 * The words of the reports and suggestions UI for ONE module: `<textKey>.feedback.<key>` when the module wrote its own
 * (the stores say "This store is no longer available"), else the shared `feedback.<key>`.
 */
export function useFeedbackText(target: () => FeedbackTarget) {
    const {t, te} = useI18n()
    const keyOf = (key: string) => {
        const own = `${target().textKey}.feedback.${key}`
        return te(own) ? own : `feedback.${key}`
    }
    return {
        /** The text for a key, with its placeholders. */
        ft: (key: string, params?: Record<string, unknown>) => t(keyOf(key), params ?? {}),
        /** Whether this module (or the shared words) has the key. */
        has: (key: string) => te(`${target().textKey}.feedback.${key}`) || te(`feedback.${key}`),
    }
}

/** The sentence for a refused outcome, in the person's language. */
export function useFeedbackErrorText(target: () => FeedbackTarget) {
    const {ft} = useFeedbackText(target)
    return (outcome: Extract<FeedbackOutcome, {ok: false}>) => ft(`errors.${outcome.error}`, {seconds: outcome.retryAfter ?? 60})
}

/** The same words for ANY registered module, picked per call: the moderators' queue serves every module at once. */
export function useFeedbackTextOf() {
    const {t, te} = useI18n()
    return (module: string, key: string, params?: Record<string, unknown>) => {
        const own = `${getFeedbackTarget(module).textKey}.feedback.${key}`
        return t(te(own) ? own : `feedback.${key}`, params ?? {})
    }
}
