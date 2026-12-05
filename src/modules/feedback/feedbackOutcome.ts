/**
 * What the `feedback` Lambda answers, as plain TypeScript (no Vue, no data client): `useTargetFeedback` re-exports it,
 * and the store's draft code uses it without pulling the whole composable into the editor's chunk.
 */

/** What the Lambda answers when it refuses something the person can fix, plus `FAILED` (no answer). */
export type FeedbackError =
    | 'INVALID_INPUT' | 'TARGET_NOT_FOUND' | 'NOT_FOUND' | 'NO_CHANGE' | 'RATE_LIMITED' | 'TOO_MANY_OPEN'
    | 'ALREADY_DECIDED' | 'ALREADY_REPORTED' | 'NOT_ALLOWED' | 'ALREADY_EXISTS' | 'UNVERIFIABLE' | 'UNAVAILABLE' | 'FAILED'

export type FeedbackOutcome = {ok: true; id?: string} | {ok: false; error: FeedbackError; retryAfter?: number}

export const FEEDBACK_AUTH = {authMode: 'userPool'} as const

/** Turns a Lambda answer into an outcome. A GraphQL error is already reported by the data gateway. */
export function feedbackOutcomeOf(result: {data?: {id?: string | null; error?: string | null; retryAfter?: number | null} | null; errors?: readonly unknown[]}): FeedbackOutcome {
    const data = result.data
    if (result.errors?.length || !data) return {ok: false, error: 'FAILED'}
    if (data.error) return {ok: false, error: data.error as FeedbackError, ...(data.retryAfter ? {retryAfter: data.retryAfter} : {})}
    return {ok: true, ...(data.id ? {id: data.id} : {})}
}
