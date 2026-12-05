/**
 * Reports and suggested edits on a store (spec: brainstorms/2026-12-04-store-reports-and-suggestions-spec.md).
 * PURE TypeScript on purpose (no Vue, no Amplify, no `@/` alias): the `store-reports` Lambda, the frontend and the e2e
 * mock all import this one file, so the lists of reasons and fields cannot drift apart.
 */

/** Why somebody reports a store. */
export const REPORT_REASONS = ['closed', 'duplicate', 'scam', 'website_dead', 'other'] as const
export type ReportReason = typeof REPORT_REASONS[number]

/** Why a moderator takes a store offline (an owner unpublishing their own store gives none). */
export const UNPUBLISH_REASONS = ['duplicate', 'scam', 'not_a_store', 'other'] as const
export type UnpublishReason = typeof UNPUBLISH_REASONS[number]

/** Why a suggested edit was turned down. */
export const DECLINE_REASONS = ['incorrect', 'not_needed', 'not_appropriate', 'other'] as const
export type DeclineReason = typeof DECLINE_REASONS[number]

export const REPORT_STATUSES = ['open', 'confirmed', 'dismissed'] as const
export type ReportStatus = typeof REPORT_STATUSES[number]

export const SUGGESTION_STATUSES = ['open', 'accepted', 'declined'] as const
export type SuggestionStatus = typeof SUGGESTION_STATUSES[number]

/** The store fields somebody can suggest a new value for, one per suggestion. */
export const SUGGESTIBLE_FIELDS = [
    'name', 'description', 'url', 'priceRange', 'shippingTime', 'shipFrom', 'paymentMethods', 'languages', 'tags',
] as const
export type SuggestibleField = typeof SUGGESTIBLE_FIELDS[number]

import {
    CUSTOMER_SERVICE_LANGUAGE_VALUES,
    PAYMENT_METHOD_VALUES,
    PRICE_RANGE_VALUES,
    SHIPPING_TIME_VALUES,
    SHIP_FROM_VALUES,
} from './storeOptions'

/** `text`: one string. `option`: one string out of a list (or none). `list`: several strings. */
export type FieldKind = 'text' | 'option' | 'list'

export interface SuggestibleFieldSpec {
    /** The attribute of the `Store` row (and of the draft payload, where the names differ: see `PAYLOAD_KEY`). */
    attribute: string
    /** The key in the Draft payload (`StorePayload`). */
    payloadKey: string
    kind: FieldKind
    /** Longest text, or longest single item of a list. */
    maxLength: number
    /** Most items of a list. */
    maxItems?: number
    /** The only values the field accepts (a fixed list); absent for free text and for tag ids. */
    allowed?: readonly string[]
}

export const FIELD_SPECS: Record<SuggestibleField, SuggestibleFieldSpec> = {
    name: {attribute: 'name', payloadKey: 'name', kind: 'text', maxLength: 120},
    description: {attribute: 'description', payloadKey: 'description', kind: 'text', maxLength: 5000},
    url: {attribute: 'url', payloadKey: 'url', kind: 'text', maxLength: 2048},
    priceRange: {attribute: 'priceRange', payloadKey: 'priceRange', kind: 'option', maxLength: 40, allowed: PRICE_RANGE_VALUES},
    shippingTime: {attribute: 'shippingTime', payloadKey: 'shippingTime', kind: 'option', maxLength: 40, allowed: SHIPPING_TIME_VALUES},
    shipFrom: {attribute: 'shipFrom', payloadKey: 'shipFrom', kind: 'list', maxLength: 40, maxItems: 20, allowed: SHIP_FROM_VALUES},
    paymentMethods: {attribute: 'paymentMethods', payloadKey: 'paymentMethods', kind: 'list', maxLength: 40, maxItems: 20, allowed: PAYMENT_METHOD_VALUES},
    languages: {attribute: 'customerServiceLanguages', payloadKey: 'customerServiceLanguages', kind: 'list', maxLength: 40, maxItems: 20, allowed: CUSTOMER_SERVICE_LANGUAGE_VALUES},
    tags: {attribute: 'tagIds', payloadKey: 'tagIds', kind: 'list', maxLength: 128, maxItems: 40},
}

/** The proposed value of a suggestion: text, an option (or null to clear it), or a list. */
export type SuggestionValue = string | string[] | null

export const MAX_NOTE_LENGTH = 300
/** A person may have this many open reports + suggestions at once (owners and moderators acting on a store are exempt). */
export const MAX_OPEN_ITEMS = 30
/** ... and send this many per hour. */
export const MAX_SENDS_PER_HOUR = 30

export function isReportReason(value: unknown): value is ReportReason {
    return (REPORT_REASONS as readonly unknown[]).includes(value)
}

export function isUnpublishReason(value: unknown): value is UnpublishReason {
    return (UNPUBLISH_REASONS as readonly unknown[]).includes(value)
}

export function isDeclineReason(value: unknown): value is DeclineReason {
    return (DECLINE_REASONS as readonly unknown[]).includes(value)
}

export function isSuggestibleField(value: unknown): value is SuggestibleField {
    return (SUGGESTIBLE_FIELDS as readonly unknown[]).includes(value)
}

const strings = (list: unknown): string[] => Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string') : []

/**
 * Cleans a proposed value to the shape of its field, or returns `undefined` when it does not fit (wrong type, too long,
 * empty where a value is required). Text is trimmed; a list is de-duplicated and keeps its order; an empty option is `null`.
 */
export function cleanSuggestionValue(field: SuggestibleField, value: unknown): SuggestionValue | undefined {
    const spec = FIELD_SPECS[field]
    if (spec.kind === 'text') {
        if (typeof value !== 'string') return undefined
        const text = value.trim()
        // A store always has a name; a website may be cleared only through the owner's own editor, never a suggestion.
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
    // Payment methods and tags are required on a store (publishing refuses without one): never suggest an empty list.
    if (!items.length && (field === 'paymentMethods' || field === 'tags')) return undefined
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

/** The live value of a suggestible field, read off a `Store` row, in the shape of a suggestion value. */
export function liveSuggestionValue(field: SuggestibleField, store: Record<string, unknown>): SuggestionValue {
    const spec = FIELD_SPECS[field]
    const raw = store[spec.attribute]
    if (spec.kind === 'list') return strings(raw)
    if (typeof raw === 'string' && raw) return raw
    return spec.kind === 'option' ? null : ''
}
