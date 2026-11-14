import {computed, type ComputedRef} from 'vue'
import {useI18n} from 'vue-i18n'

export const PRICE_RANGE_VALUES = ['budget', 'mid-range', 'premium'] as const
export const SHIPPING_TIME_VALUES = ['same_day', 'next_day', 'several_days', 'several_weeks', 'months'] as const
export const SHIP_FROM_VALUES = ['eu', 'china', 'us', 'canada'] as const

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

    return {priceRangeOptions, shippingTimeOptions, shipFromOptions}
}
