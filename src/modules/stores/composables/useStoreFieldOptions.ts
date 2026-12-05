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
        'budget': t('stores.filterPriceRangeBudget'),
        'mid-range': t('stores.filterPriceRangeMidRange'),
        'premium': t('stores.filterPriceRangePremium'),
    }
    const priceRangeIcons: Record<string, string> = {
        'budget': 'mdi:cash-minus',
        'mid-range': 'mdi:cash',
        'premium': 'mdi:cash-plus',
    }

    const shippingTimeLabels: Record<string, string> = {
        same_day: t('stores.filterShippingTimeSameDay'),
        next_day: t('stores.filterShippingTimeNextDay'),
        several_days: t('stores.filterShippingTimeSeveralDays'),
        several_weeks: t('stores.filterShippingTimeSeveralWeeks'),
        months: t('stores.filterShippingTimeMonths'),
    }
    const shippingTimeIcons: Record<string, string> = {
        same_day: 'mdi:rocket-launch-outline',
        next_day: 'mdi:truck-fast-outline',
        several_days: 'mdi:truck-outline',
        several_weeks: 'mdi:clock-outline',
        months: 'mdi:calendar-clock-outline',
    }

    const shipFromLabels: Record<string, string> = {
        eu: t('stores.filterShipFromEu'),
        china: t('stores.filterShipFromChina'),
        us: t('stores.filterShipFromUs'),
        canada: t('stores.filterShipFromCanada'),
    }
    const shipFromIcons: Record<string, string> = {
        eu: 'circle-flags:eu',
        china: 'circle-flags:cn',
        us: 'circle-flags:us',
        canada: 'circle-flags:ca',
    }

    const paymentMethodLabels: Record<string, string> = {
        ideal: t('stores.paymentIdeal'),
        paypal: t('stores.paymentPaypal'),
        credit_card: t('stores.paymentCreditCard'),
        bancontact: t('stores.paymentBancontact'),
        apple_pay: t('stores.paymentApplePay'),
        google_pay: t('stores.paymentGooglePay'),
        bank_transfer: t('stores.paymentBankTransfer'),
        pin: t('stores.paymentPin'),
        cash: t('stores.paymentCash'),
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
        en: t('stores.langEnglish'),
        nl: t('stores.langDutch'),
        de: t('stores.langGerman'),
        fr: t('stores.langFrench'),
        zh: t('stores.langChinese'),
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
