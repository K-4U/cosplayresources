import {computed, type ComputedRef} from 'vue'
import {useI18n} from 'vue-i18n'

import {
    CUSTOMER_SERVICE_LANGUAGE_VALUES,
    PAYMENT_METHOD_VALUES,
    PHYSICAL_PAYMENT_VALUES,
    PRICE_RANGE_VALUES,
    SHIPPING_TIME_VALUES,
    SHIP_FROM_VALUES,
} from '../storeOptions'

export {
    CUSTOMER_SERVICE_LANGUAGE_VALUES,
    PAYMENT_METHOD_VALUES,
    PHYSICAL_PAYMENT_VALUES,
    PRICE_RANGE_VALUES,
    SHIPPING_TIME_VALUES,
    SHIP_FROM_VALUES,
}

export interface StoreFieldOption {
    value: string
    label: string
    icon: string
}

/**
 * Shared label/icon definitions for the Store model's single-select enum fields
 * (`priceRange`, `shippingTime`, `shipFrom`) — consumed by the filter facets, the
 * edit/add forms, and the detail view so labels/icons never drift between them.
 */
export function useStoreFieldOptions(): {
    priceRangeOptions: ComputedRef<StoreFieldOption[]>
    shippingTimeOptions: ComputedRef<StoreFieldOption[]>
    shipFromOptions: ComputedRef<StoreFieldOption[]>
    paymentMethodOptions: ComputedRef<StoreFieldOption[]>
    customerServiceLanguageOptions: ComputedRef<StoreFieldOption[]>
} {
    const {t} = useI18n()

    const priceRangeLabels: Record<string, string> = {
        'budget': t('stores.filter.price.range.budget'),
        'mid-range': t('stores.filter.price.range.midRange'),
        'premium': t('stores.filter.price.range.premium'),
    }
    const priceRangeIcons: Record<string, string> = {
        'budget': 'mdi:cash-minus',
        'mid-range': 'mdi:cash',
        'premium': 'mdi:cash-plus',
    }

    const shippingTimeLabels: Record<string, string> = {
        same_day: t('stores.filter.shipping.time.sameDay'),
        next_day: t('stores.filter.shipping.time.nextDay'),
        several_days: t('stores.filter.shipping.time.several.days'),
        several_weeks: t('stores.filter.shipping.time.several.weeks'),
        months: t('stores.filter.shipping.time.months'),
    }
    const shippingTimeIcons: Record<string, string> = {
        same_day: 'mdi:rocket-launch-outline',
        next_day: 'mdi:truck-fast-outline',
        several_days: 'mdi:truck-outline',
        several_weeks: 'mdi:clock-outline',
        months: 'mdi:calendar-clock-outline',
    }

    const shipFromLabels: Record<string, string> = {
        netherlands: t('stores.filter.ship.from.netherlands'),
        belgium: t('stores.filter.ship.from.belgium'),
        eu: t('stores.filter.ship.from.eu'),
        china: t('stores.filter.ship.from.china'),
        us: t('stores.filter.ship.from.us'),
        canada: t('stores.filter.ship.from.canada'),
    }
    const shipFromIcons: Record<string, string> = {
        netherlands: 'circle-flags:nl',
        belgium: 'circle-flags:be',
        eu: 'circle-flags:eu',
        china: 'circle-flags:cn',
        us: 'circle-flags:us',
        canada: 'circle-flags:ca',
    }

    const paymentMethodLabels: Record<string, string> = {
        ideal: t('stores.payment.ideal'),
        paypal: t('stores.payment.paypal'),
        credit_card: t('stores.payment.creditCard'),
        bancontact: t('stores.payment.bancontact'),
        apple_pay: t('stores.payment.applePay'),
        google_pay: t('stores.payment.googlePay'),
        bank_transfer: t('stores.payment.bankTransfer'),
        pin: t('stores.payment.pin'),
        cash: t('stores.payment.cash'),
    }
    const paymentMethodIcons: Record<string, string> = {
        ideal: 'cib:ideal',
        paypal: 'logos:paypal',
        credit_card: 'mdi:credit-card-outline',
        bancontact: 'mdi:credit-card-chip-outline',
        apple_pay: 'mdi:apple',
        google_pay: 'mdi:google',
        bank_transfer: 'mdi:bank-outline',
        pin: 'mdi:credit-card-wireless-outline',
        cash: 'mdi:cash',
    }

    const customerServiceLanguageLabels: Record<string, string> = {
        en: t('stores.lang.english'),
        nl: t('stores.lang.dutch'),
        de: t('stores.lang.german'),
        fr: t('stores.lang.french'),
        zh: t('stores.lang.chinese'),
    }
    const customerServiceLanguageIcons: Record<string, string> = {
        en: 'circle-flags:gb',
        nl: 'circle-flags:nl',
        de: 'circle-flags:de',
        fr: 'circle-flags:fr',
        zh: 'circle-flags:cn',
    }

    const priceRangeOptions = computed<StoreFieldOption[]>(() => PRICE_RANGE_VALUES.map(value => ({
        value,
        label: priceRangeLabels[value] ?? value,
        icon: priceRangeIcons[value] ?? 'mdi:cash',
    })))

    const shippingTimeOptions = computed<StoreFieldOption[]>(() => SHIPPING_TIME_VALUES.map(value => ({
        value,
        label: shippingTimeLabels[value] ?? value,
        icon: shippingTimeIcons[value] ?? 'mdi:truck-outline',
    })))

    const shipFromOptions = computed<StoreFieldOption[]>(() => SHIP_FROM_VALUES.map(value => ({
        value,
        label: shipFromLabels[value] ?? value,
        icon: shipFromIcons[value] ?? 'mdi:map-marker-outline',
    })))

    const paymentMethodOptions = computed<StoreFieldOption[]>(() => PAYMENT_METHOD_VALUES.map(value => ({
        value,
        label: paymentMethodLabels[value] ?? value,
        icon: paymentMethodIcons[value] ?? 'mdi:credit-card-outline',
    })))

    const customerServiceLanguageOptions = computed<StoreFieldOption[]>(() => CUSTOMER_SERVICE_LANGUAGE_VALUES.map(value => ({
        value,
        label: customerServiceLanguageLabels[value] ?? value,
        icon: customerServiceLanguageIcons[value] ?? 'mdi:translate',
    })))

    return {priceRangeOptions, shippingTimeOptions, shipFromOptions, paymentMethodOptions, customerServiceLanguageOptions}
}
