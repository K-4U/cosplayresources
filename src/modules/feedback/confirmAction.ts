import type {FeedbackConfirm, FeedbackConfirmOption} from './types'

/**
 * The pure rules of the confirm step of a report (what confirming does to the target besides recording the decision),
 * shared by the decision buttons and their unit test. PURE TypeScript: no Vue, no registry.
 * Every confirmation has a step (the optional note); the actions are what some reasons add to it.
 */

/** The options a report with this reason offers to this decider; none when the target is gone (nothing to act on) or the reason has no action. */
export function confirmOptionsFor(confirm: FeedbackConfirm, reason: string | null | undefined, removed: boolean, staff: boolean): readonly FeedbackConfirmOption[] {
    if (removed) return []
    const values = reason && confirm.optionsFor ? confirm.optionsFor(reason) : confirm.optionsFor ? [] : confirm.options.map(option => option.value)
    return confirm.options.filter(option => values.includes(option.value) && (staff || option.forOwner))
}

/** Confirming this report takes something to do to the target (the options above are not empty). */
export function asksConfirmAction(confirm: FeedbackConfirm, reason: string | null | undefined, removed: boolean, staff: boolean): boolean {
    return confirmOptionsFor(confirm, reason, removed, staff).length > 0
}

/** The reason has an action that happens whatever the decider picks (a store's owner confirming a scam: it goes offline). */
export function confirmHasHiddenAction(confirm: FeedbackConfirm, reason: string | null | undefined, removed: boolean, staff: boolean): boolean {
    return !staff && confirmOptionsFor(confirm, reason, removed, true).length > 0 && !asksConfirmAction(confirm, reason, removed, false)
}

/** "No action in the system" is one of the choices for this reason. */
export function allowsNoAction(confirm: FeedbackConfirm, reason: string | null | undefined): boolean {
    const allow = confirm.allowNone
    return typeof allow === 'function' ? !!reason && allow(reason) : !!allow
}

/** The option that is picked first for a report's reason; '' is "no action in the system". */
export function defaultConfirmAction(confirm: FeedbackConfirm, reason: string | null | undefined, offered: readonly FeedbackConfirmOption[] = confirm.options): string {
    const own = reason ? confirm.defaultFor?.(reason) : undefined
    if (own !== undefined && offered.some(option => option.value === own)) return own
    return allowsNoAction(confirm, reason) ? '' : offered[0]?.value ?? ''
}

/** What the decision sends as `action` and `text`: only what the decider was offered, and only an option with an input carries a text. */
export function confirmPayload(confirm: FeedbackConfirm, reason: string | null | undefined, picked: string, text: string, staff: boolean): {action?: string; text?: string} {
    const option = confirmOptionsFor(confirm, reason, false, staff).find(candidate => candidate.value === picked)
    if (!option) return {}
    return {action: option.value, text: option.input === 'text' ? text.trim() : undefined}
}

/** An option that asks for a text cannot be sent without one. */
export function confirmNeedsText(confirm: FeedbackConfirm, picked: string, text: string): boolean {
    return confirm.options.find(candidate => candidate.value === picked)?.input === 'text' && !text.trim()
}
