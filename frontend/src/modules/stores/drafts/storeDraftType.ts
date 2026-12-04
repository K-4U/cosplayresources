import type {DraftType} from '@/drafts/types'

/** The editable fields of a store: what a Draft row stores and what Publish copies onto the live `Store`. */
export interface StorePayload {
    url: string
    name: string
    description: string
    faviconUrl: string
    priceRange: string | null
    tagIds: string[]
    shippingTime: string | null
    shipFrom: string[]
    paymentMethods: string[]
    customerServiceLanguages: string[]
}

/** Light descriptor (registered on `StoresModule`); the class itself is only loaded by the editors. */
export const STORE_DRAFT_TYPE: DraftType<StorePayload> = {
    entityType: 'Store',
    subject: 'Store',
    icon: 'mdi:store',
    labelKey: 'common.stores',
    itemKey: 'drafts.item.store',
    editPath: id => `/stores/${id}/edit`,
    viewPath: id => `/stores/${id}`,
    titleOf: payload => payload.name || payload.url,
    createEntity: async deps => new (await import('./StoreDraft')).StoreDraft(deps),
}
