/**
 * The module-agnostic part of reports and suggested edits (design: brainstorms/2026-12-05-generic-feedback-design.md).
 * PURE TypeScript on purpose (no Vue, no Amplify, no `@/` alias): the `feedback` Lambda, the frontend and the e2e mock
 * all import this one file, so the limits, statuses and value rules cannot drift apart. What a module can be reported
 * for, and which fields it takes suggestions on, is declared by the module (the stores do in
 * `src/modules/stores/storeOptions.ts`).
 */

/** Why a suggested edit was turned down. */
export const DECLINE_REASONS = ['incorrect', 'not_needed', 'not_appropriate', 'other'] as const
export type DeclineReason = typeof DECLINE_REASONS[number]

export const REPORT_STATUSES = ['open', 'confirmed', 'dismissed'] as const
export type ReportStatus = typeof REPORT_STATUSES[number]

export const SUGGESTION_STATUSES = ['open', 'accepted', 'declined'] as const
export type SuggestionStatus = typeof SUGGESTION_STATUSES[number]

export const MAX_NOTE_LENGTH = 300
/** The text a decider hands to a confirm action (a comment's replacement): the engine's cap, a module may cap lower. */
export const MAX_ACTION_TEXT_LENGTH = 2000
/** A person may have this many open reports + suggestions at once (owners and moderators acting on a target are exempt). */
export const MAX_OPEN_ITEMS = 30
/** ... and send this many per hour. */
export const MAX_SENDS_PER_HOUR = 30

/** `text`: one string. `option`: one string out of a list (or none). `list`: several strings. */
export type FieldKind = 'text' | 'option' | 'list'

/** How one suggestible field of a module's entity is read, limited and cleaned. */
export interface FieldSpec {
    /** The attribute of the live row. */
    attribute: string
    /** The key in the Draft payload of the entity, when a draft names it differently. */
    payloadKey: string
    kind: FieldKind
    /** Longest text, or longest single item of a list. */
    maxLength: number
    /** Most items of a list. */
    maxItems?: number
    /** The only values the field accepts (a fixed list); absent for free text and for ids. */
    allowed?: readonly string[]
    /** A list that may never be suggested empty (the entity is required to have at least one item). */
    nonEmpty?: boolean
}

/** The proposed value of a suggestion: text, an option (or null to clear it), or a list. */
export type SuggestionValue = string | string[] | null

/** Whether `value` is one of `list` (a narrowing guard for the `as const` lists modules declare). */
export function isOneOf<T extends string>(list: readonly T[], value: unknown): value is T {
    return (list as readonly unknown[]).includes(value)
}

export function isDeclineReason(value: unknown): value is DeclineReason {
    return isOneOf(DECLINE_REASONS, value)
}

const strings = (list: unknown): string[] => Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string') : []

/**
 * Cleans a proposed value to the shape of its field, or returns `undefined` when it does not fit (wrong type, too long,
 * empty where a value is required). Text is trimmed; a list is de-duplicated and keeps its order; an empty option is `null`.
 */
export function cleanSuggestionValue(spec: FieldSpec, value: unknown): SuggestionValue | undefined {
    if (spec.kind === 'text') {
        if (typeof value !== 'string') return undefined
        const text = value.trim()
        // Text fields are required on a row: clearing one is done through the owner's own editor, never a suggestion.
        if (!text || text.length > spec.maxLength) return undefined
        return text
    }
    if (spec.kind === 'option') {
        if (value === null || value === undefined || value === '') return null
        if (typeof value !== 'string' || value.length > spec.maxLength) return undefined
        if (spec.allowed && !spec.allowed.includes(value)) return undefined
        return value
    }
    if (!Array.isArray(value) || value.length !== strings(value).length) return undefined
    const items = [...new Set(strings(value).map(item => item.trim()).filter(Boolean))]
    if (items.length > (spec.maxItems ?? 20) || items.some(item => item.length > spec.maxLength)) return undefined
    if (spec.allowed && items.some(item => !spec.allowed!.includes(item))) return undefined
    if (!items.length && spec.nonEmpty) return undefined
    return items
}

/** Order-insensitive for lists: "the same value" decides whether a suggestion changes anything. */
export function sameSuggestionValue(a: unknown, b: unknown): boolean {
    const norm = (value: unknown) => {
        if (Array.isArray(value)) return JSON.stringify([...strings(value)].sort())
        if (value === undefined || value === null || value === '') return 'null'
        return JSON.stringify(value)
    }
    return norm(a) === norm(b)
}

/** The live value of a suggestible field, read off a row, in the shape of a suggestion value. */
export function readSuggestionValue(spec: FieldSpec, row: Record<string, unknown>): SuggestionValue {
    const raw = row[spec.attribute]
    if (spec.kind === 'list') return strings(raw)
    if (typeof raw === 'string' && raw) return raw
    return spec.kind === 'option' ? null : ''
}

/** The value of a suggestion (`proposedValue` / `baseValue` travel as JSON strings) as the value itself. */
export function parseFeedbackValue(raw: unknown): SuggestionValue {
    if (typeof raw !== 'string') return (raw ?? null) as SuggestionValue
    try {
        return JSON.parse(raw) as SuggestionValue
    } catch {
        return raw
    }
}
