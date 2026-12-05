import {computed, ref, toValue, type MaybeRefOrGetter} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import {captureHandledError, trackEvent} from '@/plugins/sentry'
import {listAll} from '@/utils/listAll'
import {byCity} from '../utils/location'

export type LocationRecord = Schema['Location']['type']

/** What the Lambda answers when it refuses something the person can fix. */
export type LocationError =
    | 'ADDRESS_NOT_FOUND' | 'DUPLICATE' | 'LOOKUP_FAILED' | 'RATE_LIMITED' | 'FAILED'
    | 'INVALID_POSTCODE' | 'INVALID_HOUSE_NUMBER' | 'INVALID_ADDITION' | 'INVALID_INPUT' | 'STORE_NOT_FOUND' | 'LOCATION_NOT_FOUND'

export type LocationOutcome =
    | {ok: true}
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

/** The branches that are not soft-deleted among a list of rows (a closed one stays on the page). */
export const liveLocations = (rows: readonly LocationRecord[]) => rows.filter(row => !row.deletedAt)

/** The branches a visitor can still go to: not deleted, not closed. The only ones that count as a shop in a list, a filter or a sort. */
export const openLocations = (rows: readonly LocationRecord[]) => rows.filter(row => !row.deletedAt && !row.closedAt)

/**
 * The shops of ONE store and the owner's and the moderators' direct actions on them (`store-locations` Lambda, which decides
 * what the caller may do). A visitor reports a shop or suggests a missing one through the generic feedback engine, not here.
 * A closed shop stays in `locations` (shown as closed); `open` counts only the shops a visitor can still go to.
 */
export function useStoreLocations(storeId: MaybeRefOrGetter<string | null | undefined>) {
    const client = useData()

    const locations = ref<LocationRecord[]>([])
    const loading = ref(false)
    const loadFailed = ref(false)

    const sorted = computed(() => byCity(locations.value))
    const open = computed(() => openLocations(locations.value))

    async function load() {
        const id = toValue(storeId)
        if (!id) {
            locations.value = []
            return
        }
        loading.value = true
        try {
            const {items, errors} = await listAll<LocationRecord>(nextToken =>
                (client.models.Location as any).listLocationByStoreId({storeId: id}, {nextToken: nextToken ?? undefined}))
            loadFailed.value = errors.length > 0
            locations.value = liveLocations(items)
        } catch (error) {
            loadFailed.value = true
            captureHandledError(error, {context: 'useStoreLocations.load'})
        } finally {
            loading.value = false
        }
    }

    /** Turns a Lambda answer into an outcome. A GraphQL error is already reported by the data gateway. */
    function outcomeOf(result: {data?: {error?: string | null; retryAfter?: number | null} | null; errors?: readonly unknown[]}): LocationOutcome {
        const data = result.data
        if (result.errors?.length || !data) return {ok: false, error: 'FAILED'}
        if (data.error) return {ok: false, error: data.error as LocationError, ...(data.retryAfter ? {retryAfter: data.retryAfter} : {})}
        return {ok: true}
    }

    /** Adds a shop at once (the store's owner, a moderator). */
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
        trackEvent('location_added', {outcome: outcome.ok ? 'added' : outcome.error.toLowerCase()})
        if (outcome.ok) await load()
        return outcome
    }

    /** Soft-deletes a shop (the store's owner, a moderator). */
    async function remove(locationId: string): Promise<boolean> {
        const result = await client.mutations.removeLocation({id: locationId}, AUTH)
        const ok = !result.errors?.length && result.data === true
        if (ok) await load()
        return ok
    }

    return {locations, sorted, open, loading, loadFailed, load, add, remove}
}

/** What `useStoreLocations` hands out: the store page owns one, the shops card and the feedback context read from it. */
export type StoreLocations = ReturnType<typeof useStoreLocations>

/** Every shop a visitor can still go to, grouped by store (closed ones left out): the cards and "near me" need them for the whole list. */
export function useAllStoreLocations() {
    const client = useData()
    const byStore = ref(new Map<string, LocationRecord[]>())
    const loaded = ref(false)

    async function load() {
        try {
            const {items} = await listAll<LocationRecord>(nextToken => client.models.Location.list({nextToken: nextToken ?? undefined, limit: 1000}) as any)
            const grouped = new Map<string, LocationRecord[]>()
            for (const row of openLocations(items)) grouped.set(row.storeId, [...(grouped.get(row.storeId) ?? []), row])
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
