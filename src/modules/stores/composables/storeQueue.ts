import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import type {FeedbackQueue} from '@/modules/feedback/types'
import {listAll} from '@/utils/listAll'
import {liveLocations, type LocationRecord} from './useStoreLocations'
import type {StoreTagRecord} from './useStoreTagCategories'

export type StoreRecord = Schema['Store']['type']

/**
 * What the stores add to the moderators' queue (`FeedbackTarget.queue`): every store (the names, and the live value a
 * suggested edit is shown against), the tags, and the branches (a report about a shop names its address from them).
 */
export const STORE_QUEUE: FeedbackQueue = {
    async load() {
        const client = useData()
        const [stores, tags, locations] = await Promise.all([
            listAll<StoreRecord>(token => client.models.Store.list({nextToken: token ?? undefined, limit: 1000}) as any),
            listAll<StoreTagRecord>(token => client.models.StoreTag.list({nextToken: token ?? undefined, limit: 1000, filter: {deletedAt: {attributeExists: false}}}) as any),
            listAll<LocationRecord>(token => client.models.Location.list({nextToken: token ?? undefined, limit: 1000}) as any),
        ])
        const errors = [...stores.errors, ...tags.errors, ...locations.errors]
        if (errors.length) throw new Error(errors[0]?.message ?? 'Store.list failed')
        return {
            entities: new Map(stores.items.map(row => [row.id, row])),
            context: {tags: tags.items, locations: new Map(liveLocations(locations.items).map(row => [row.id, row]))},
        }
    },
}
