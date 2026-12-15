import {ref} from 'vue'
import {z} from 'zod'
import {DraftEntity, type UnpublishOptions} from '@/drafts/DraftEntity'
import {captureHandledError} from '@/plugins/sentry'
import type {DraftDeps, LiveRecord} from '@/drafts/types'
import {unpublishStoreWithReason} from '../composables/storeOffline'
import {isOneOf} from '@/modules/feedback/core'
import {STORE_UNPUBLISH_REASONS} from '../storeOptions'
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
    // Written by the `feedback` Lambda only (the banners on the store page and in the editor).
    closedAt?: string | null
    websiteDownAt?: string | null
    unpublishedReason?: string | null
    unpublishedNote?: string | null
    duplicateOfStoreId?: string | null
}

const strings = (list: (string | null)[] | null | undefined) => (list ?? []).filter((v): v is string => v != null)

/**
 * A store's working copy. No files: the screenshot is made by a Lambda from the live row, so a store draft simply
 * has none until it is published.
 */
export class StoreDraft extends DraftEntity<StorePayload, StoreLive> {
    /**
     * How many approved shops the store has. Not part of the payload (shops are their own rows, written at once):
     * the editor keeps it current, and publishing a store without a website needs at least one.
     */
    readonly approvedLocationCount = ref(0)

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

    protected override slugSource(payload: StorePayload) {
        return {name: payload.name, fallback: 'store'}
    }

    protected toLiveInput(payload: StorePayload, ctx: { live: StoreLive | null; userId: string | null }) {
        // On update `null` clears a field; `undefined` would leave the stored value untouched.
        const clear = ctx.live ? null : undefined
        // A store without a website has nothing to ship: those two answers are not kept.
        const online = !!payload.url.trim()
        return {
            url: payload.url,
            name: payload.name,
            description: payload.description,
            faviconUrl: payload.faviconUrl || clear,
            priceRange: payload.priceRange || clear,
            tagIds: payload.tagIds,
            shippingTime: online ? payload.shippingTime || clear : clear,
            shipFrom: online && payload.shipFrom.length ? payload.shipFrom : clear,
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

    /** What publishing requires: a name, a website or a shop, at least one tag and one payment method. */
    override publishSchema() {
        const {t} = this.deps
        return z.object({
            name: z.string().trim().min(1, t('stores.validation.required')),
            url: z.string().optional(),
            tagIds: z.array(z.string()).min(1, t('stores.validation.tagRequired')),
            paymentMethods: z.array(z.string()).min(1, t('stores.validation.paymentRequired')),
        }).superRefine((value, ctx) => {
            if (!value.url?.trim() && this.approvedLocationCount.value === 0) {
                ctx.addIssue({code: z.ZodIssueCode.custom, path: ['url'], message: t('stores.validation.urlOrLocation')})
            }
        })
    }

    /**
     * EVERY store unpublish goes through the `feedback` Lambda, so the banner fields (why it went offline) can never be
     * stale: a moderator gives a reason and a note, an owner none (and the Lambda clears an earlier banner). A refusal throws: the editor shows its "could not unpublish" toast.
     */
    protected override async takeOffline(options?: UnpublishOptions): Promise<StoreLive> {
        const id = this.entityId.value
        const reason = isOneOf(STORE_UNPUBLISH_REASONS, options?.reason) ? options.reason : undefined
        const outcome = await unpublishStoreWithReason(this.deps.client, id, reason, options?.note)
        if (!outcome.ok) throw new Error(`Store.unpublish: ${outcome.error}`)
        // The Lambda wrote the banner fields: read the row again so the page shows them.
        const fresh = await this.model.get({id})
        return (fresh?.data as StoreLive | null) ?? {...this.live.value!, published: false}
    }

    protected override onlineFields() {
        return {unpublishedReason: null, unpublishedNote: null, unpublishedAt: null, duplicateOfStoreId: null}
    }

    /** Takes every shop with it when the store goes: a store that was never published, or a published one deleted. */
    protected override async onRemoved(): Promise<void> {
        await this.removeLocations()
    }

    protected override async onNeverPublishedGone(): Promise<void> {
        await this.removeLocations()
    }

    private async removeLocations() {
        try {
            await this.deps.client.mutations?.removeStoreLocations({storeId: this.entityId.value})
        } catch (error) {
            captureHandledError(error, {context: 'StoreDraft.removeLocations'})
        }
    }
}
