/**
 * The pure rules about a shop address (a branch of a store), shared by the two Lambdas that write one: `store-locations`
 * (the owner's and the moderators' direct add) and `feedback` (a suggested branch, through the Store adapter). PURE
 * TypeScript on purpose (no AWS, no clock): parsing what was typed, the same-address key and the words an audit row shows.
 * PDOK itself is `functions/store-locations/src/pdok.ts`, the only file that knows it.
 */

/** Secondary index Amplify creates for `index('storeId')` on `Location` (pluralised lower-camel model + `By` + field). */
export const LOCATION_STORE_INDEX = 'locationsByStoreId';

export const MAX_ADDITION_LENGTH = 8;

const POSTCODE_PATTERN = /^[1-9][0-9]{3}\s?[A-Za-z]{2}$/;
const ADDITION_PATTERN = /^[A-Za-z0-9-]{1,8}$/;

export interface AddressQuery {
    /** Normalised: `1234AB`. */
    postcode: string;
    houseNumber: number;
    /** One upper-case letter. */
    houseLetter?: string;
    houseNumberAddition?: string;
}

export interface Address extends AddressQuery {
    street: string;
    city: string;
    lat: number;
    lng: number;
}

export type GeocodeResult = { found: true; address: Address } | { found: false };

/** Turns a postcode + house number into an address. Throws when the service is unreachable (see pdok.ts). */
export interface Geocoder {
    lookup(query: AddressQuery): Promise<GeocodeResult>;
}

/** `1012 js` -> `1012JS`; undefined when it is not a Dutch postcode shape. */
export function normalisePostcode(value: unknown): string | undefined {
    if (typeof value !== 'string' || !POSTCODE_PATTERN.test(value.trim())) return undefined;
    return value.trim().replace(/\s/g, '').toUpperCase();
}

/**
 * The single free-text `addition` of the UI: `a` -> letter A; `2` / `bis` -> addition; `a-2` / `a 2` / `a2` -> both.
 * Returns undefined for an invalid addition (too long, odd characters). Empty input is a valid "no addition".
 */
export function parseAddition(value: unknown): { houseLetter?: string; houseNumberAddition?: string } | undefined {
    if (value === undefined || value === null) return {};
    if (typeof value !== 'string') return undefined;
    const text = value.trim().replace(/\s+/g, '-').replace(/^-+|-+$/g, '');
    if (!text) return {};
    if (!ADDITION_PATTERN.test(text)) return undefined;

    // A single letter, optionally followed by a separator or a digit and the rest: `bis` is NOT letter b + "is".
    const match = /^([A-Za-z])(?:-([A-Za-z0-9-]+)|(\d[A-Za-z0-9-]*))?$/.exec(text);
    if (match) {
        const rest = match[2] ?? match[3];
        return {houseLetter: match[1].toUpperCase(), ...(rest ? {houseNumberAddition: rest} : {})};
    }
    return {houseNumberAddition: text};
}

/** The house number as a query: a valid integer 1..99999 or undefined. */
export function parseHouseNumber(value: unknown): number | undefined {
    return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 99999 ? value : undefined;
}

/**
 * What a person typed (`postcode`, `houseNumber`, a free-text `addition`) as an address query; undefined when any part is
 * invalid. The ONE place that decides what a usable branch address looks like.
 */
export function parseAddressInput(input: { postcode: unknown; houseNumber: unknown; addition?: unknown }): AddressQuery | undefined {
    const postcode = normalisePostcode(input.postcode);
    const houseNumber = parseHouseNumber(input.houseNumber);
    const addition = parseAddition(input.addition);
    if (!postcode || houseNumber === undefined || !addition) return undefined;
    return {postcode, houseNumber, ...addition};
}

export function formatHouseNumber(item: { houseNumber: number; houseLetter?: string | null; houseNumberAddition?: string | null }): string {
    return `${item.houseNumber}${item.houseLetter ?? ''}${item.houseNumberAddition ? `-${item.houseNumberAddition}` : ''}`;
}

/** "Dam 1, Amsterdam": what the audit row and a suggestion's value show. */
export function describeAddress(item: Record<string, any>): string {
    return `${item.street} ${formatHouseNumber(item as any)}, ${item.city}`;
}

/** Same store + postcode + number + letter + addition is the same branch. */
export function addressKey(item: Record<string, any>): string {
    return [
        String(item.postcode ?? '').toUpperCase(),
        item.houseNumber,
        String(item.houseLetter ?? '').toUpperCase(),
        String(item.houseNumberAddition ?? '').toLowerCase(),
    ].join('|');
}
