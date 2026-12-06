import type {Address, AddressQuery, Geocoder} from '#modules/stores/address';

/**
 * The ONLY file that knows PDOK (the Dutch government geocoder, "Locatieserver"). Everything else talks to the
 * `Geocoder` interface from `amplify/modules/stores/address.ts`, so replacing PDOK (its successor, "Location API", is a parallel service)
 * is a change to this one file. No API key, no auth header. The BAG data behind it is CC0.
 */
export const PDOK_URL = 'https://api.pdok.nl/bzk/locatieserver/search/v3_1/free';
export const PDOK_TIMEOUT_MS = 5_000;
const FIELDS = 'weergavenaam,straatnaam,huisnummer,huisletter,huisnummertoevoeging,postcode,woonplaatsnaam,centroide_ll';

/** One document of the response. `huisletter` and `huisnummertoevoeging` are only present when the address has one. */
export interface PdokDoc {
    straatnaam?: string;
    huisnummer?: number;
    huisletter?: string;
    huisnummertoevoeging?: string;
    postcode?: string;
    woonplaatsnaam?: string;
    centroide_ll?: string;
}

/**
 * The request URL. A bare house number matches every letter and addition (`huisnummer:5` also returns 5B, 5C, ...), so
 * an absent letter / addition is excluded explicitly (`-huisletter:*`, verified live 2026-12-04). Values are validated
 * before they get here (letters, digits, hyphen) and the addition is quoted because it may contain a hyphen.
 */
export function buildUrl(query: AddressQuery): string {
    const parts = [`postcode:${query.postcode}`, `huisnummer:${query.houseNumber}`];
    parts.push(query.houseLetter ? `huisletter:${query.houseLetter}` : '-huisletter:*');
    parts.push(query.houseNumberAddition ? `huisnummertoevoeging:"${query.houseNumberAddition}"` : '-huisnummertoevoeging:*');
    const params = new URLSearchParams({q: parts.join(' and '), fq: 'type:adres', rows: '3', fl: FIELDS});
    return `${PDOK_URL}?${params.toString()}`;
}

/** `centroide_ll` is "POINT(lng lat)": LONGITUDE FIRST. Returns [lat, lng]. */
export function parseCentroid(value: string | undefined): [number, number] | undefined {
    const match = /^POINT\(\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s*\)$/.exec(value ?? '');
    if (!match) return undefined;
    const lng = Number(match[1]);
    const lat = Number(match[2]);
    return [lat, lng];
}

function toAddress(doc: PdokDoc): Address | undefined {
    const point = parseCentroid(doc.centroide_ll);
    if (!doc.straatnaam || !doc.woonplaatsnaam || !doc.postcode || !doc.huisnummer || !point) return undefined;
    return {
        street: doc.straatnaam,
        city: doc.woonplaatsnaam,
        postcode: doc.postcode.replace(/\s/g, '').toUpperCase(),
        houseNumber: doc.huisnummer,
        ...(doc.huisletter ? {houseLetter: doc.huisletter.toUpperCase()} : {}),
        ...(doc.huisnummertoevoeging ? {houseNumberAddition: doc.huisnummertoevoeging} : {}),
        lat: point[0],
        lng: point[1],
    };
}

/** The address when EXACTLY ONE document has the asked letter and addition; undefined (not found) otherwise. */
export function pickAddress(docs: PdokDoc[], query: AddressQuery): Address | undefined {
    const exact = docs.filter(doc =>
        doc.huisnummer === query.houseNumber
        && (doc.huisletter ?? '').toUpperCase() === (query.houseLetter ?? '').toUpperCase()
        && (doc.huisnummertoevoeging ?? '').toLowerCase() === (query.houseNumberAddition ?? '').toLowerCase());
    return exact.length === 1 ? toAddress(exact[0]) : undefined;
}

export interface PdokOptions {
    fetchFn?: typeof fetch;
    timeoutMs?: number;
}

/** Network errors and 5xx are retried once; a 4xx or a not-found answer is not. Throws when PDOK is unreachable. */
export function createPdokGeocoder(options: PdokOptions = {}): Geocoder {
    const fetchFn = options.fetchFn ?? fetch;
    const timeoutMs = options.timeoutMs ?? PDOK_TIMEOUT_MS;

    async function fetchOnce(url: string): Promise<{retry: boolean; body?: unknown; error?: Error}> {
        try {
            const response = await fetchFn(url, {signal: AbortSignal.timeout(timeoutMs), headers: {accept: 'application/json'}});
            if (response.status >= 500) return {retry: true, error: new Error(`PDOK answered ${response.status}`)};
            if (!response.ok) return {retry: false, error: new Error(`PDOK answered ${response.status}`)};
            return {retry: false, body: await response.json()};
        }
        catch (error) {
            return {retry: true, error: error instanceof Error ? error : new Error(String(error))};
        }
    }

    return {
        async lookup(query) {
            const url = buildUrl(query);
            let result = await fetchOnce(url);
            if (result.retry) result = await fetchOnce(url);
            if (result.error) throw result.error;

            const docs = (result.body as {response?: {docs?: PdokDoc[]}} | undefined)?.response?.docs;
            if (!Array.isArray(docs)) throw new Error('PDOK answered with an unexpected body');
            const address = pickAddress(docs, query);
            return address ? {found: true, address} : {found: false};
        },
    };
}
