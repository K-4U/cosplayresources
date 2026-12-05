import type {ReviewKind} from '../composables/useReviewQueue'

/** The icon of each kind of review row (full literals, so the icon generator finds them). */
export const REVIEW_KIND_ICON: Record<ReviewKind, string> = {
    shopSuggestion: 'mdi:map-marker-plus-outline',
    shopFlag: 'mdi:map-marker-alert-outline',
    storeReport: 'mdi:flag-outline',
    storeSuggestion: 'mdi:pencil-outline',
}
