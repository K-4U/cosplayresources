/**
 * Everything pure about the store's fixed answers and what the feedback engine (`src/modules/feedback/`) needs from them: the
 * values of the fields with a fixed set of answers, the report reasons, the reasons a moderator takes a store offline for, and
 * the fields somebody can suggest a new value for. PURE TypeScript on purpose (no Vue, no i18n, no Amplify, no `@/` alias):
 * the `feedback` Lambda's Store adapter, the registered `FeedbackTarget` (`./feedback.ts`), the e2e mock and
 * `useStoreFieldOptions` (which adds the labels and icons) all import this one file, so the lists cannot drift apart.
 * Spec: brainstorms/2026-12-04-store-reports-and-suggestions-spec.md; branches: the "Branches" section of
 * brainstorms/2026-12-05-generic-feedback-design.md.
 */
import type {FieldSpec} from '../feedback/core'

export const PRICE_RANGE_VALUES = ['budget', 'mid-range', 'premium'] as const
export const SHIPPING_TIME_VALUES = ['same_day', 'next_day', 'several_days', 'several_weeks', 'months'] as const
export const SHIP_FROM_VALUES = ['netherlands', 'belgium', 'eu', 'china', 'us', 'canada'] as const
const EU_COUNTRY_VALUES: readonly string[] = ['netherlands', 'belgium']

/** Shipping from an EU country means shipping from the EU: EU cannot be taken off while one of them is selected. */
export const isEuImplied = (shipFrom: readonly string[]): boolean => shipFrom.some(value => EU_COUNTRY_VALUES.includes(value))

/** The selection with EU added when a selected country implies it. */
export const withImpliedEu = (shipFrom: readonly string[]): string[] =>
    isEuImplied(shipFrom) && !shipFrom.includes('eu') ? [...shipFrom, 'eu'] : [...shipFrom]

export const PAYMENT_METHOD_VALUES = ['ideal', 'paypal', 'credit_card', 'bancontact', 'apple_pay', 'google_pay', 'bank_transfer', 'pin', 'cash'] as const
/** Ways to pay in a shop: only offered to a store that has one. */
export const PHYSICAL_PAYMENT_VALUES: readonly string[] = ['pin', 'cash']
export const CUSTOMER_SERVICE_LANGUAGE_VALUES = ['en', 'nl', 'de', 'fr', 'zh'] as const

/**
 * Why somebody reports ONE BRANCH of a store (a shop address): these reasons carry the branch (`subTargetId`, the `Location`
 * id). Confirming one of them can close the branch (it stays, shown as closed) or delete it, or do nothing.
 */
export const BRANCH_REPORT_REASONS = ['branch_closed', 'branch_wrong_address', 'branch_not_a_shop'] as const
export type BranchReportReason = typeof BRANCH_REPORT_REASONS[number]

/** Why somebody reports a store, or one of its branches. */
export const REPORT_REASONS = ['closed', 'duplicate', 'scam', 'website_dead', ...BRANCH_REPORT_REASONS, 'screenshot', 'other'] as const
export type ReportReason = typeof REPORT_REASONS[number]

/**
 * Why staff remove a store's website screenshot (the image file is deleted and no new one is taken until staff allow it
 * again). The same list is the choice in the store page's menu and what confirming a `screenshot` report offers.
 */
export const SCREENSHOT_REMOVE_REASONS = ['inappropriate', 'bad_capture', 'requested'] as const
export type ScreenshotRemoveReason = typeof SCREENSHOT_REMOVE_REASONS[number]

export const isScreenshotRemoveReason = (reason: unknown): reason is ScreenshotRemoveReason => (SCREENSHOT_REMOVE_REASONS as readonly unknown[]).includes(reason)

/** What confirming a branch report can do to the branch (besides "nothing": confirmed without an action). */
export const BRANCH_ACTIONS = ['close_branch', 'delete_branch'] as const
export type BranchAction = typeof BRANCH_ACTIONS[number]

/** The actions each branch reason offers: a branch that is closed can stay as a closed one; a wrong address can only go. */
export const BRANCH_ACTIONS_FOR: Readonly<Record<BranchReportReason, readonly BranchAction[]>> = {
    branch_closed: ['close_branch', 'delete_branch'],
    branch_wrong_address: ['delete_branch'],
    branch_not_a_shop: ['delete_branch'],
}

export const isBranchReason = (reason: unknown): reason is BranchReportReason => (BRANCH_REPORT_REASONS as readonly unknown[]).includes(reason)

/**
 * Why a moderator takes a store offline (an owner unpublishing their own store gives none). Store-only (`not_a_store`), so it
 * is the store's own list: it shows up as `confirm.options` on the registered target and `confirmActions` on the Lambda adapter.
 */
export const STORE_UNPUBLISH_REASONS = ['duplicate', 'scam', 'not_a_store', 'other'] as const
export type UnpublishReason = typeof STORE_UNPUBLISH_REASONS[number]

/** The store fields somebody can suggest a new value for, one per suggestion. */
export const SUGGESTIBLE_FIELDS = [
    'name', 'description', 'url', 'priceRange', 'shippingTime', 'shipFrom', 'paymentMethods', 'languages', 'tags', 'locations',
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
    // A branch address to ADD (never a live value to compare with: the store's branches are their own rows). What is sent is
    // `branchAddress.ts`' "1234AB 12 a"; what is kept is the verified "Street 12a, City" (see the adapter's `prepareSuggestion`).
    locations: {attribute: 'location', payloadKey: 'location', kind: 'text', maxLength: 200},
}
