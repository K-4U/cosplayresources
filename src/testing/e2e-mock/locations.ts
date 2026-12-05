import type {JsonRecord} from './state'

/**
 * The mock's stand-in for the PDOK address lookup of the `store-locations` Lambda: a handful of Dutch postcode
 * areas (the first four digits) with a city, a street and a centre point. Any postcode inside one of these areas
 * "exists" (for every house number); any other postcode answers ADDRESS_NOT_FOUND. Deterministic, no network.
 */
const AREAS: Record<string, {city: string; street: string; lat: number; lng: number}> = {
  '1011': {city: 'Amsterdam', street: 'Nieuwmarkt', lat: 52.3724, lng: 4.9006},
  '2011': {city: 'Haarlem', street: 'Grote Houtstraat', lat: 52.3787, lng: 4.6316},
  '2511': {city: 'Den Haag', street: 'Grote Marktstraat', lat: 52.0786, lng: 4.3107},
  '3011': {city: 'Rotterdam', street: 'Coolsingel', lat: 51.9225, lng: 4.4792},
  '3511': {city: 'Utrecht', street: 'Oudegracht', lat: 52.0939, lng: 5.1176},
  '3811': {city: 'Amersfoort', street: 'Langestraat', lat: 52.1561, lng: 5.3878},
  '4811': {city: 'Breda', street: 'Ginnekenstraat', lat: 51.5871, lng: 4.7756},
  '5611': {city: 'Eindhoven', street: 'Stratumseind', lat: 51.4381, lng: 5.4778},
  '6211': {city: 'Maastricht', street: 'Maastrichter Smedenstraat', lat: 50.8493, lng: 5.6897},
  '6511': {city: 'Nijmegen', street: 'Molenstraat', lat: 51.8433, lng: 5.8609},
  '6811': {city: 'Arnhem', street: 'Korenmarkt', lat: 51.9851, lng: 5.8987},
  '7511': {city: 'Enschede', street: 'Oude Markt', lat: 52.2215, lng: 6.8937},
  '8011': {city: 'Zwolle', street: 'Diezerstraat', lat: 52.5083, lng: 6.0916},
  '8911': {city: 'Leeuwarden', street: 'Nieuwestad', lat: 53.2012, lng: 5.7999},
  '9711': {city: 'Groningen', street: 'Herestraat', lat: 53.2194, lng: 6.5665},
}

export interface MockAddress {
  postcode: string
  houseNumber: number
  houseLetter?: string
  houseNumberAddition?: string
  street: string
  city: string
  lat: number
  lng: number
}

/** `1234 ab` -> `1234AB`; null when it is not a Dutch postcode. */
export function normalisePostcode(raw: string): string | null {
  const match = /^([1-9][0-9]{3})\s?([A-Za-z]{2})$/.exec(raw.trim())
  return match ? `${match[1]}${match[2]!.toUpperCase()}` : null
}

/** The one free-text addition field: `a` is a letter, `2` / `bis` an addition, `a-2` both. */
export function parseAddition(raw: string | null | undefined): {houseLetter?: string; houseNumberAddition?: string} {
  const text = (raw ?? '').trim()
  if (!text) return {}
  const match = /^([A-Za-z])(?:[\s-]+(.+))?$/.exec(text)
  if (match) return {houseLetter: match[1]!.toUpperCase(), ...(match[2] ? {houseNumberAddition: match[2].trim()} : {})}
  return {houseNumberAddition: text.replace(/^[\s-]+/, '')}
}

/** A tiny, stable nudge so two houses in one postcode do not sit on exactly the same point. */
function nudge(seed: string): number {
  let hash = 0
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) % 997
  return (hash / 997 - 0.5) * 0.004
}

export function geocodeMock(postcode: string, houseNumber: number, addition: string | null | undefined): MockAddress | null {
  const area = AREAS[postcode.slice(0, 4)]
  if (!area) return null
  const {houseLetter, houseNumberAddition} = parseAddition(addition)
  const seed = `${postcode}${houseNumber}${houseLetter ?? ''}${houseNumberAddition ?? ''}`
  return {
    postcode, houseNumber, ...(houseLetter ? {houseLetter} : {}), ...(houseNumberAddition ? {houseNumberAddition} : {}),
    street: area.street, city: area.city,
    lat: Number((area.lat + nudge(seed)).toFixed(6)), lng: Number((area.lng + nudge(`${seed}x`)).toFixed(6)),
  }
}

/** "Dam 1a-2, Amsterdam": what an audit row and a suggested branch show (the mirror of the Lambda's `describeAddress`). */
export function describeAddress(item: JsonRecord | MockAddress): string {
  const {street, houseNumber, houseLetter, houseNumberAddition, city} = item as JsonRecord
  return `${street} ${houseNumber}${houseLetter ?? ''}${houseNumberAddition ? `-${houseNumberAddition}` : ''}, ${city}`
}

/** Same store + postcode + number + letter + addition is the same branch (the mirror of the Lambda's `addressKey`). */
export function addressKey(item: JsonRecord | MockAddress): string {
  const {postcode, houseNumber, houseLetter, houseNumberAddition} = item as JsonRecord
  return [String(postcode ?? '').toUpperCase(), houseNumber, String(houseLetter ?? '').toUpperCase(), String(houseNumberAddition ?? '').toLowerCase()].join('|')
}

/** The same address, in the record shape of a Location. */
export function addressRecord(address: MockAddress, label: string | null | undefined): JsonRecord {
  return {
    postcode: address.postcode, houseNumber: address.houseNumber,
    ...(address.houseLetter ? {houseLetter: address.houseLetter} : {}),
    ...(address.houseNumberAddition ? {houseNumberAddition: address.houseNumberAddition} : {}),
    street: address.street, city: address.city, lat: address.lat, lng: address.lng,
    ...(label?.trim() ? {label: label.trim().slice(0, 60)} : {}),
  }
}

/**
 * Richer data for looking at the feature in a browser (`VITE_E2E_MOCK_DEMO=true`, see `.claude/launch.json`): a chain
 * with six shops, a webshop with two shops and a shop with no website. The suggested shop and the report on a shop of the demo are
 * generic feedback rows: see `feedbackDemo.ts`.
 * Never seeded in the test runs: the e2e specs depend on `Foam Depot` being the only store.
 */
export function demoRecords(ids: {admin: string; moderator: string; cosplayer: string; maker: string}, stamp: string): Record<string, JsonRecord[]> {
  const base = {createdAt: stamp, updatedAt: stamp}
  const branch = (id: string, storeId: string, postcode: string, houseNumber: number, label?: string, addition?: string): JsonRecord => {
    const address = geocodeMock(postcode, houseNumber, addition)!
    return {id, storeId, ...addressRecord(address, label), suggestedBy: ids.admin, approvedBy: ids.admin, ...base}
  }
  return {
    Store: [
      {
        id: 'store-chain', name: 'Stoffenparadijs', url: 'https://example.com/stoffenparadijs',
        description: 'A chain of fabric shops with a big cosplay corner: satin, stretch, faux leather and lining by the metre. Order online or pick it up in a shop.',
        tagIds: ['st-fabric'], priceRange: 'budget', shippingTime: 'next_day', shipFrom: ['eu'],
        paymentMethods: ['ideal', 'credit_card', 'pin', 'cash'], customerServiceLanguages: ['nl', 'en'],
        owner: ids.admin, published: true, ...base,
      },
      {
        id: 'store-wigs', name: 'De Pruikenwinkel', url: 'https://example.com/pruikenwinkel',
        description: 'Styled and unstyled wigs, wig caps and heat-safe fibre. Two shops where you can try them on.',
        tagIds: ['st-fabric'], priceRange: 'mid-range', shippingTime: 'several_days', shipFrom: ['eu'],
        paymentMethods: ['ideal', 'paypal', 'pin'], customerServiceLanguages: ['nl'],
        owner: ids.admin, published: true, ...base,
      },
      {
        id: 'store-local', name: 'Knutselhoek Maastricht',
        description: 'A small craft shop with foam, glue, paint and tools. No website: just walk in.',
        tagIds: ['st-fabric'], priceRange: 'budget', paymentMethods: ['pin', 'cash'], customerServiceLanguages: ['nl'],
        owner: ids.admin, published: true, ...base,
      },
    ],
    Location: [
      branch('loc-chain-utrecht', 'store-chain', '3511AB', 12, 'Utrecht Oudegracht'),
      branch('loc-chain-amsterdam', 'store-chain', '1011PA', 40, 'Amsterdam Centrum'),
      branch('loc-chain-rotterdam', 'store-chain', '3011AD', 8, undefined),
      branch('loc-chain-denhaag', 'store-chain', '2511CA', 101, 'Den Haag'),
      branch('loc-chain-eindhoven', 'store-chain', '5611EM', 3, undefined, '2'),
      branch('loc-chain-groningen', 'store-chain', '9711LA', 22, 'Groningen Binnenstad'),
      branch('loc-wigs-zwolle', 'store-wigs', '8011CJ', 5, 'Zwolle'),
      branch('loc-wigs-arnhem', 'store-wigs', '6811CG', 17, 'Arnhem Korenmarkt', 'a'),
      branch('loc-local-maastricht', 'store-local', '6211CK', 9),
    ],
  }
}
