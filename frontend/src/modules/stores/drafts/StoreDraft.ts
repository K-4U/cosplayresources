import {z} from 'zod'
import {DraftEntity} from '@/drafts/DraftEntity'
import type {DraftDeps, LiveRecord} from '@/drafts/types'
import {STORE_DRAFT_TYPE, type StorePayload} from './storeDraftType'

export interface StoreLive extends LiveRecord {
    url?: string | null
    name?: string | null
    description?: string | null
    faviconUrl?: string | null
    priceRange?: string | null
    tagIds?: (string | null)[] | null
    shippingTime?: string | null
    shipFrom?: (string | null)[] | null
    paymentMethods?: (string | null)[] | null
    customerServiceLanguages?: (string | null)[] | null
}

const strings = (list: (string | null)[] | null | undefined) => (list ?? []).filter((v): v is string => v != null)

/**
 * A store's working copy. No files: the screenshot is made by a Lambda from the live row, so a store draft simply
 * has none until it is published.
 */
export class StoreDraft extends DraftEntity<StorePayload, StoreLive> {
    constructor(deps: DraftDeps) {
        super(STORE_DRAFT_TYPE, deps)
    }

    protected emptyPayload(): StorePayload {
        return {
            url: '', name: '', description: '', faviconUrl: '', priceRange: null, tagIds: [], shippingTime: null,
            shipFrom: [], paymentMethods: [], customerServiceLanguages: [],
        }
    }

    protected fromLive(live: StoreLive): StorePayload {
        return {
            url: live.url ?? '',
            name: live.name ?? '',
            description: live.description ?? '',
            faviconUrl: live.faviconUrl ?? '',
            priceRange: live.priceRange ?? null,
            tagIds: strings(live.tagIds),
            shippingTime: live.shippingTime ?? null,
            shipFrom: strings(live.shipFrom),
            paymentMethods: strings(live.paymentMethods),
            customerServiceLanguages: strings(live.customerServiceLanguages),
        }
    }

    protected toLiveInput(payload: StorePayload, ctx: { live: StoreLive | null; userId: string | null }) {
        // On update `null` clears a field; `undefined` would leave the stored value untouched.
        const clear = ctx.live ? null : undefined
        return {
            url: payload.url,
            name: payload.name,
            description: payload.description,
            faviconUrl: payload.faviconUrl || clear,
            priceRange: payload.priceRange || clear,
            tagIds: payload.tagIds,
            shippingTime: payload.shippingTime || clear,
            shipFrom: payload.shipFrom.length ? payload.shipFrom : clear,
            paymentMethods: payload.paymentMethods,
            customerServiceLanguages: payload.customerServiceLanguages.length ? payload.customerServiceLanguages : clear,
            ...(ctx.live ? {owner: ctx.live.owner ?? ctx.userId ?? undefined} : {}),
        }
    }

    protected override normalize(payload: StorePayload): StorePayload {
        return {...payload, url: payload.url.trim(), name: payload.name.trim(), description: payload.description.trim()}
    }

    /** An address or a name is enough to be worth keeping. */
    protected override isBlank(payload: StorePayload): boolean {
        return !payload.name.trim() && !payload.url.trim()
    }

    /** What publishing requires: a name, at least one tag and one payment method. */
    override publishSchema() {
        const {t} = this.deps
        return z.object({
            name: z.string().trim().min(1, t('stores.validationRequired')),
            tagIds: z.array(z.string()).min(1, t('stores.validationTagRequired')),
            paymentMethods: z.array(z.string()).min(1, t('stores.validationPaymentRequired')),
        })
    }
}
