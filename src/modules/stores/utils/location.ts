import type {Schema} from '@amplify/data/resource'
import {formatPostcode} from './postcode'

/** What every list of shops reads: a branch (closed ones carry `closedAt`). */
export type AddressLike = Pick<Schema['Location']['type'], 'postcode' | 'houseNumber' | 'street' | 'city'>
    & {houseLetter?: string | null; houseNumberAddition?: string | null; label?: string | null; closedAt?: string | null}

/** "Oudegracht 12A-2" */
export function streetLine(location: AddressLike): string {
    const addition = location.houseNumberAddition ? `-${location.houseNumberAddition}` : ''
    return `${location.street} ${location.houseNumber}${location.houseLetter ?? ''}${addition}`
}

/** "3511 AB Utrecht" */
export function cityLine(location: AddressLike): string {
    return `${formatPostcode(location.postcode)} ${location.city}`
}

/** The name of a shop in a list: its label, else its city. */
export function locationTitle(location: AddressLike): string {
    return location.label?.trim() || location.city
}

/** Opens the address in Google Maps. A plain link, never a request from our page. */
export function mapsUrl(location: AddressLike): string {
    const query = `${streetLine(location)}, ${formatPostcode(location.postcode)} ${location.city}`
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}

/** A closed branch stays on the list, but is not a shop to go to. */
export const isClosedBranch = (location: {closedAt?: string | null}): boolean => !!location.closedAt

/** By city, then street: the order of a list when nobody asked for "nearest". */
export function byCity<T extends AddressLike>(locations: readonly T[]): T[] {
    return [...locations].sort((a, b) => a.city.localeCompare(b.city) || a.street.localeCompare(b.street) || a.houseNumber - b.houseNumber)
}
