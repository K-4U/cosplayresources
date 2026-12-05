/** The icon of each kind of shop row in the queue (full literals, so the icon generator finds them). */
export const SHOP_KIND_ICON = {
    shopSuggestion: 'mdi:map-marker-plus-outline',
    shopFlag: 'mdi:map-marker-alert-outline',
} as const
export type ShopKind = keyof typeof SHOP_KIND_ICON
