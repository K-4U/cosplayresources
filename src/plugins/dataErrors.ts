import {ref} from 'vue'
import {useToastStore} from '@/stores/toast'
import {captureHandledError} from '@/plugins/sentry'

/** Set by `useAuth` whenever the session changes. Lives here so the data layer never imports `useAuth` (cycle). */
export const viewerIsAdmin = ref(false)

/**
 * The live site: a production build of the `main` branch. Sandboxes, dev servers, preview builds and the e2e mock
 * build are not production. This is the same split Sentry uses to decide whether it is switched on.
 */
export const isProductionSite =
    import.meta.env.PROD && import.meta.env.VITE_E2E_MOCK !== 'true' && import.meta.env.VITE_SENTRY_BRANCH === 'main'

/** Production: only admins see failures. Everywhere else (dev, sandbox, preview): everybody does. */
export function failuresAreVisible(): boolean {
    return !isProductionSite || viewerIsAdmin.value
}

/**
 * THE one place a failed read or write ends up. Every call through `useData()` / `useStorage()` lands here:
 * - always `console.error`
 * - Sentry, when Sentry is switched on (production builds of `main`; `captureHandledError` is a no-op elsewhere)
 * - a red toast, per `failuresAreVisible()`
 */
/** Refusals the page answers itself with a friendly message: no raw toast, no Sentry event. */
const EXPECTED_REFUSALS = ['MFA_REQUIRED']

/** A failed subscription delivers a plain `{errors: [{message}]}` object instead of an Error. */
function messageOf(error: unknown): string {
    if (typeof error !== 'object' || error === null) return String(error ?? 'Unknown error')
    const {message, errors} = error as {message?: unknown; errors?: Array<{message?: unknown} | null>}
    const text = message || (Array.isArray(errors) && errors[0]?.message)
    return typeof text === 'string' ? text : 'Unknown error'
}

export function reportDataFailure(operation: string, error: unknown, extra: Record<string, unknown> = {}): void {
    const message = error instanceof Error ? error.message : messageOf(error)
    const failure = error instanceof Error ? error : new Error(`[Data] ${operation}: ${message}`)
    const expected = EXPECTED_REFUSALS.some(refusal => message.includes(refusal))

    // Before the console: Sentry also captures `console.error`, and skips an Error it already has. The other way round
    // the event would lose this context.
    if (!expected) captureHandledError(failure, {context: `data.${operation}`, operation, ...extra}, operation)
    console.error(`[Data] ${operation}:`, failure, extra)
    if (expected) return

    if (!failuresAreVisible()) return
    try {
        useToastStore().failure(`Data error (${operation}): ${message}`)
    } catch (toastError) {
        // The toast store needs an active Pinia; never let showing the failure hide the failure.
        console.error('[Data] could not show the failure toast', toastError)
    }
}

/** A GraphQL response carries failures in `errors` instead of throwing. Reports them and hands the result back. */
export function reportGraphqlErrors(operation: string, result: unknown): void {
    const errors = (result as {errors?: Array<{message?: string}>} | null | undefined)?.errors
    if (!Array.isArray(errors) || errors.length === 0) return
    reportDataFailure(operation, new Error(errors[0]?.message ?? 'Unknown GraphQL error'), {
        errorCount: errors.length,
        errors,
    })
}
