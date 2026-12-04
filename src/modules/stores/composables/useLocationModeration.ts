import {computed, ref} from 'vue'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'
import {listAll} from '@/utils/listAll'
import type {LocationFlagRecord, LocationRecord, LocationSuggestionRecord} from './useStoreLocations'

const AUTH = {authMode: 'userPool'} as const

export type RejectReason = 'duplicate' | 'not_a_shop' | 'wrong_address' | 'other'

/** The moderators' queue: shop suggestions waiting for a decision and reports on shops that are live. */
export function useLocationModeration() {
    const client = useData()
    const suggestions = ref<LocationSuggestionRecord[]>([])
    const flags = ref<LocationFlagRecord[]>([])
    const locations = ref(new Map<string, LocationRecord>())
    const storeNames = ref(new Map<string, string>())
    const loading = ref(false)
    const failed = ref(false)

    const pendingCount = computed(() => suggestions.value.length + flags.value.length)

    async function load() {
        loading.value = true
        failed.value = false
        try {
            const [sug, flg, locs, stores] = await Promise.all([
                listAll<LocationSuggestionRecord>(token => (client.models.LocationSuggestion as any).list({filter: {status: {eq: 'pending'}}, nextToken: token ?? undefined, ...AUTH})),
                listAll<LocationFlagRecord>(token => (client.models.LocationFlag as any).list({filter: {status: {eq: 'open'}}, nextToken: token ?? undefined, ...AUTH})),
                listAll<LocationRecord>(token => client.models.Location.list({nextToken: token ?? undefined, limit: 1000}) as any),
                listAll<{id: string; name?: string | null}>(token => client.models.Store.list({nextToken: token ?? undefined, limit: 1000}) as any),
            ])
            suggestions.value = sug.items
            flags.value = flg.items
            locations.value = new Map(locs.items.map(row => [row.id, row]))
            storeNames.value = new Map(stores.items.map(row => [row.id, row.name ?? '']))
        } catch (error) {
            failed.value = true
            captureHandledError(error, {context: 'useLocationModeration.load'})
        } finally {
            loading.value = false
        }
    }

    async function decide(id: string, decision: 'approve' | 'reject', reason?: RejectReason, note?: string) {
        const result = await client.mutations.reviewLocation({id, decision, reason, note: note?.trim() || undefined}, AUTH)
        const ok = !result.errors?.length && result.data !== false
        if (ok) await load()
        return ok
    }

    async function resolve(id: string, outcome: 'dismissed' | 'removed') {
        const result = await client.mutations.resolveFlag({id, outcome}, AUTH)
        const ok = !result.errors?.length && result.data !== false
        if (ok) await load()
        return ok
    }

    return {suggestions, flags, locations, storeNames, loading, failed, pendingCount, load, decide, resolve}
}
