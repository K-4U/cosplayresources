import type {UnpublishReason} from './storeFeedback'

/**
 * What the `store-reports` Lambda answers, as plain TypeScript (no Vue, no data client): `useStoreFeedback` re-exports it,
 * and `StoreDraft` uses `unpublishStoreWithReason` without pulling the whole composable into the editor's chunk.
 */

/** What the `store-reports` Lambda answers when it refuses something the person can fix, plus `FAILED` (no answer). */
export type FeedbackError =
    | 'INVALID_INPUT' | 'STORE_NOT_FOUND' | 'NOT_FOUND' | 'NO_CHANGE' | 'RATE_LIMITED' | 'TOO_MANY_OPEN'
    | 'ALREADY_DECIDED' | 'NOT_ALLOWED' | 'FAILED'

export type FeedbackOutcome = {ok: true; id?: string} | {ok: false; error: FeedbackError; retryAfter?: number}

export const FEEDBACK_AUTH = {authMode: 'userPool'} as const

/** Turns a Lambda answer into an outcome. A GraphQL error is already reported by the data gateway. */
export function feedbackOutcomeOf(result: {data?: {id?: string | null; error?: string | null; retryAfter?: number | null} | null; errors?: readonly unknown[]}): FeedbackOutcome {
    const data = result.data
    if (result.errors?.length || !data) return {ok: false, error: 'FAILED'}
    if (data.error) return {ok: false, error: data.error as FeedbackError, ...(data.retryAfter ? {retryAfter: data.retryAfter} : {})}
    return {ok: true, ...(data.id ? {id: data.id} : {})}
}

/** Takes a store offline with a reason (moderators) or without one (its owner): the `store-reports` Lambda writes the banner. */
export async function unpublishStoreWithReason(
    client: {mutations?: Record<string, any>},
    storeId: string,
    reason?: UnpublishReason,
    note?: string,
): Promise<FeedbackOutcome> {
    const result = await client.mutations?.unpublishStore({storeId, reason, note: note?.trim() || undefined}, FEEDBACK_AUTH)
    return feedbackOutcomeOf(result ?? {})
}
