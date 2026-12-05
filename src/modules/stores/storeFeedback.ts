/**
 * What a store declares to the generic feedback engine (`src/modules/feedback/`): its report reasons, the fields somebody can
 * suggest a new value for, and the reasons a moderator can take a store offline for. Spec:
 * brainstorms/2026-12-04-store-reports-and-suggestions-spec.md.
 * PURE TypeScript on purpose (no Vue, no Amplify, no `@/` alias): the `feedback` Lambda's Store adapter, the registered
 * `FeedbackTarget` (`./feedback.ts`) and the e2e mock all import this one file, so the lists cannot drift apart.
 * The helpers (cleaning, comparing, reading a value) are the generic ones of `src/modules/feedback/core.ts`; the frontend
 * reads these lists through the registered target.
 */
import type {FieldSpec} from '../feedback/core'
import {
    CUSTOMER_SERVICE_LANGUAGE_VALUES,
    PAYMENT_METHOD_VALUES,
    PRICE_RANGE_VALUES,
    SHIPPING_TIME_VALUES,
    SHIP_FROM_VALUES,
} from './storeOptions'

/** Why somebody reports a store. */
export const REPORT_REASONS = ['closed', 'duplicate', 'scam', 'website_dead', 'other'] as const
export type ReportReason = typeof REPORT_REASONS[number]

/**
 * Why a moderator takes a store offline (an owner unpublishing their own store gives none). Store-only (`not_a_store`), so it
 * is the store's own list: it shows up as `unpublishReasons` on the registered target and the Lambda adapter.
 */
export const STORE_UNPUBLISH_REASONS = ['duplicate', 'scam', 'not_a_store', 'other'] as const
export type UnpublishReason = typeof STORE_UNPUBLISH_REASONS[number]

/** The store fields somebody can suggest a new value for, one per suggestion. */
export const SUGGESTIBLE_FIELDS = [
    'name', 'description', 'url', 'priceRange', 'shippingTime', 'shipFrom', 'paymentMethods', 'languages', 'tags',
] as const
export type SuggestibleField = typeof SUGGESTIBLE_FIELDS[number]

export const FIELD_SPECS: Record<SuggestibleField, FieldSpec> = {
    name: {attribute: 'name', payloadKey: 'name', kind: 'text', maxLength: 120},
    description: {attribute: 'description', payloadKey: 'description', kind: 'text', maxLength: 5000},
    url: {attribute: 'url', payloadKey: 'url', kind: 'text', maxLength: 2048},
    priceRange: {attribute: 'priceRange', payloadKey: 'priceRange', kind: 'option', maxLength: 40, allowed: PRICE_RANGE_VALUES},
    shippingTime: {attribute: 'shippingTime', payloadKey: 'shippingTime', kind: 'option', maxLength: 40, allowed: SHIPPING_TIME_VALUES},
    shipFrom: {attribute: 'shipFrom', payloadKey: 'shipFrom', kind: 'list', maxLength: 40, maxItems: 20, allowed: SHIP_FROM_VALUES},
    paymentMethods: {attribute: 'paymentMethods', payloadKey: 'paymentMethods', kind: 'list', maxLength: 40, maxItems: 20, allowed: PAYMENT_METHOD_VALUES, nonEmpty: true},
    languages: {attribute: 'customerServiceLanguages', payloadKey: 'customerServiceLanguages', kind: 'list', maxLength: 40, maxItems: 20, allowed: CUSTOMER_SERVICE_LANGUAGE_VALUES},
    tags: {attribute: 'tagIds', payloadKey: 'tagIds', kind: 'list', maxLength: 128, maxItems: 40, nonEmpty: true},
}
