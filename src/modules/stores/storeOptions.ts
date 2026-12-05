/**
 * The values of the store fields with a fixed set of answers. PURE TypeScript (no Vue, no i18n): the `store-reports` Lambda
 * checks suggested values against them, and `useStoreFieldOptions` adds the labels and icons.
 */

export const PRICE_RANGE_VALUES = ['budget', 'mid-range', 'premium'] as const
export const SHIPPING_TIME_VALUES = ['same_day', 'next_day', 'several_days', 'several_weeks', 'months'] as const
export const SHIP_FROM_VALUES = ['eu', 'china', 'us', 'canada'] as const
export const PAYMENT_METHOD_VALUES = ['ideal', 'paypal', 'credit_card', 'bancontact', 'apple_pay', 'google_pay', 'bank_transfer', 'pin', 'cash'] as const
/** Ways to pay in a shop: only offered to a store that has one. */
export const PHYSICAL_PAYMENT_VALUES: readonly string[] = ['pin', 'cash']
export const CUSTOMER_SERVICE_LANGUAGE_VALUES = ['en', 'nl', 'de', 'fr', 'zh'] as const
