import {computed, ref, toValue, type MaybeRefOrGetter} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import {captureHandledError, trackEvent} from '@/plugins/sentry'
import {listAll} from '@/utils/listAll'
import {useAuth} from '@/modules/users/composables/useAuth'
import {byCity} from '../utils/location'

export type LocationRecord = Schema['Location']['type']
export type LocationSuggestionRecord = Schema['LocationSuggestion']['type']
export type LocationFlagRecord = Schema['LocationFlag']['type']

/** What the Lambda answers when it refuses something the person can fix. */
export type LocationError =
    | 'ADDRESS_NOT_FOUND' | 'DUPLICATE' | 'LOOKUP_FAILED' | 'RATE_LIMITED' | 'FAILED'
    | 'INVALID_POSTCODE' | 'INVALID_HOUSE_NUMBER' | 'INVALID_ADDITION' | 'INVALID_INPUT' | 'STORE_NOT_FOUND' | 'LOCATION_NOT_FOUND'

export type LocationOutcome =
    | {ok: true; kind: 'approved' | 'pending' | 'flagged'}
    | {ok: false; error: LocationError; retryAfter?: number}

export interface NewLocation {
    postcode: string
    houseNumber: number
    addition?: string
    label?: string
}

const AUTH = {authMode: 'userPool'} as const

/** The address behind a postcode + house number, as the lookup shows it. */
export interface FoundAddress {
    postcode: string
    houseNumber: number
    houseLetter?: string | null
    houseNumberAddition?: string | null
    street: string
    city: string
}

export type LookupOutcome = {ok: true; address: FoundAddress} | {ok: false; error: LocationError; retryAfter?: number}

/** Asks the backend which street and city a postcode + house number belongs to. Writes nothing. */
export function useAddressLookup() {
    const client = useData()

    return async function lookup(input: {postcode: string; houseNumber: number; addition?: string}): Promise<LookupOutcome> {
        const result = await client.queries.lookupAddress({
            postcode: input.postcode, houseNumber: input.houseNumber, addition: input.addition?.trim() || undefined,
        }, AUTH)
        const data = result.data
        if (result.errors?.length || !data) return {ok: false, error: 'FAILED'}
        if (data.error) return {ok: false, error: data.error as LocationError, ...(data.retryAfter ? {retryAfter: data.retryAfter} : {})}
        return {ok: true, address: data as FoundAddress}
    }
}

/** The approved branches (not soft-deleted) among a list of rows. */
export const liveLocations = (rows: readonly LocationRecord[]) => rows.filter(row => !row.deletedAt)

/**
 * The shops of ONE store: the approved ones (everyone), the signed-in person's own suggestions with their answer,
 * and the actions on them. Every write is a mutation of the `store-locations` Lambda, which decides what the caller
 * may do (the store's owner and moderators are approved at once, anyone else only suggests).
 */
export function useStoreLocations(storeId: MaybeRefOrGetter<string | null | undefined>) {
    const client = useData()
    const {user} = useAuth()

    const locations = ref<LocationRecord[]>([])
    const suggestions = ref<LocationSuggestionRecord[]>([])
    const loading = ref(false)
    const loadFailed = ref(false)

    const sorted = computed(() => byCity(locations.value))
    /** Suggestions that are still waiting or were turned down, of the person looking at the page. */
    const mySuggestions = computed(() => suggestions.value.filter(row => row.owner === user.value?.userId))

    async function load() {
        const id = toValue(storeId)
        if (!id) {
            locations.value = []
            suggestions.value = []
            return
        }
        loading.value = true
        try {
            const {items, errors} = await listAll<LocationRecord>(nextToken =>
                (client.models.Location as any).listLocationByStoreId({storeId: id}, {nextToken: nextToken ?? undefined}))
            loadFailed.value = errors.length > 0
            locations.value = liveLocations(items)

            if (user.value) {
                const own = await listAll<LocationSuggestionRecord>(nextToken =>
                    (client.models.LocationSuggestion as any).listLocationSuggestionByStoreId({storeId: id}, {nextToken: nextToken ?? undefined, ...AUTH}))
                suggestions.value = own.items
            } else {
                suggestions.value = []
            }
        } catch (error) {
            loadFailed.value = true
            captureHandledError(error, {context: 'useStoreLocations.load'})
        } finally {
            loading.value = false
        }
    }

    /** Turns a Lambda answer into an outcome. A GraphQL error is already reported by the data gateway. */
    function outcomeOf(result: {data?: {kind?: string | null; error?: string | null; retryAfter?: number | null} | null; errors?: readonly unknown[]}): LocationOutcome {
        const data = result.data
        if (result.errors?.length || !data) return {ok: false, error: 'FAILED'}
        if (data.error) return {ok: false, error: data.error as LocationError, ...(data.retryAfter ? {retryAfter: data.retryAfter} : {})}
        return {ok: true, kind: (data.kind ?? 'approved') as 'approved' | 'pending' | 'flagged'}
    }

    async function add(input: NewLocation): Promise<LocationOutcome> {
        const id = toValue(storeId)
        if (!id) return {ok: false, error: 'FAILED'}
        const outcome = outcomeOf(await client.mutations.addLocation({
            storeId: id,
            postcode: input.postcode,
            houseNumber: input.houseNumber,
            addition: input.addition?.trim() || undefined,
            label: input.label?.trim() || undefined,
        }, AUTH))
        trackEvent('location_added', {outcome: outcome.ok ? outcome.kind : outcome.error.toLowerCase()})
        if (outcome.ok) await load()
        return outcome
    }

    /** Soft-deletes an approved shop (the store's owner, a moderator). */
    async function remove(locationId: string): Promise<boolean> {
        const result = await client.mutations.removeLocation({id: locationId}, AUTH)
        const ok = !result.errors?.length && result.data === true
        if (ok) await load()
        return ok
    }

    async function flag(locationId: string, reason: string, note?: string): Promise<LocationOutcome> {
        const outcome = outcomeOf(await client.mutations.flagLocation({locationId, reason, note: note?.trim() || undefined}, AUTH))
        trackEvent('location_flagged', {reason, outcome: outcome.ok ? 'sent' : outcome.error.toLowerCase()})
        return outcome
    }

    async function dismissSuggestion(suggestionId: string): Promise<boolean> {
        const result = await client.mutations.removeSuggestion({id: suggestionId}, AUTH)
        const ok = !result.errors?.length && result.data !== false
        if (ok) await load()
        return ok
    }

    return {locations, sorted, suggestions, mySuggestions, loading, loadFailed, load, add, remove, flag, dismissSuggestion}
}

/** Every approved shop of every store, grouped by store: the cards and "near me" need them for the whole list. */
export function useAllStoreLocations() {
    const client = useData()
    const byStore = ref(new Map<string, LocationRecord[]>())
    const loaded = ref(false)

    async function load() {
        try {
            const {items} = await listAll<LocationRecord>(nextToken => client.models.Location.list({nextToken: nextToken ?? undefined, limit: 1000}) as any)
            const grouped = new Map<string, LocationRecord[]>()
            for (const row of liveLocations(items)) grouped.set(row.storeId, [...(grouped.get(row.storeId) ?? []), row])
            byStore.value = grouped
        } catch (error) {
            captureHandledError(error, {context: 'useAllStoreLocations.load'})
        } finally {
            loaded.value = true
        }
    }

    return {byStore, loaded, load}
}

/** The sentence for a refused outcome, in the person's language. */
export function useLocationErrorText() {
    const {t} = useI18n()
    return (outcome: Extract<LocationOutcome, {ok: false}>) => t(`stores.locations.errors.${outcome.error}`, {seconds: outcome.retryAfter ?? 60})
}
