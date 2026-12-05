import {expect, type Locator, type Page} from '@playwright/test'
import {OWNER} from './contributeStores'
import {seed} from './contributeTips'

type Rec = Record<string, unknown>

const STAMP = '2026-03-01T10:00:00.000Z'
const base = {createdAt: STAMP, updatedAt: STAMP}

/** The address facts the mock geocoder (and so the real one) would fill in for a postcode. Hard-coded: seeds are data. */
const PLACE = {
  utrecht: {postcode: '3511AB', street: 'Oudegracht', city: 'Utrecht', lat: 52.0939, lng: 5.1176},
  amsterdam: {postcode: '1011PA', street: 'Nieuwmarkt', city: 'Amsterdam', lat: 52.3724, lng: 4.9006},
  rotterdam: {postcode: '3011AD', street: 'Coolsingel', city: 'Rotterdam', lat: 51.9225, lng: 4.4792},
  denHaag: {postcode: '2511CA', street: 'Grote Marktstraat', city: 'Den Haag', lat: 52.0786, lng: 4.3107},
  eindhoven: {postcode: '5611EM', street: 'Stratumseind', city: 'Eindhoven', lat: 51.4381, lng: 5.4778},
  groningen: {postcode: '9711LA', street: 'Herestraat', city: 'Groningen', lat: 53.2194, lng: 6.5665},
  maastricht: {postcode: '6211CK', street: 'Maastrichter Smedenstraat', city: 'Maastricht', lat: 50.8493, lng: 5.6897},
  arnhem: {postcode: '6811CG', street: 'Korenmarkt', city: 'Arnhem', lat: 51.9851, lng: 5.8987},
  zwolle: {postcode: '8011CJ', street: 'Diezerstraat', city: 'Zwolle', lat: 52.5083, lng: 6.0916},
  // A shop near Amersfoort, 17 km from the centre of postcode area 3511.
  amersfoort: {postcode: '3811AB', street: 'Langestraat', city: 'Amersfoort', lat: 52.15, lng: 5.35},
} as const
export type PlaceKey = keyof typeof PLACE

export const store = (id: string, name: string, owner: string, url?: string): Rec => ({
  id, name, ...(url ? {url} : {}), description: `${name} sells things for costumes`, tagIds: ['st-fabric'],
  paymentMethods: ['ideal'], owner, published: true, ...base,
})

export const shop = (id: string, storeId: string, place: PlaceKey, houseNumber: number, extra: {label?: string; houseNumberAddition?: string} = {}): Rec => ({
  id, storeId, ...PLACE[place], houseNumber, ...extra, suggestedBy: OWNER.admin, approvedBy: OWNER.admin, ...base,
})

/** A shop a moderator closed after a report: it stays listed, shown as closed (`Location.closedAt`). */
export const closedShop = (id: string, storeId: string, place: PlaceKey, houseNumber: number, extra: {label?: string} = {}): Rec =>
  ({...shop(id, storeId, place, houseNumber, extra), closedAt: STAMP})

/**
 * A suggested shop: a generic `Suggestion` on the field `locations`. Its value is the verified "Street 12, City" the server
 * kept, the address itself is what accepting turns into a `Location` (`prepared`).
 */
export const branchSuggestion = (id: string, storeId: string, owner: string, place: PlaceKey, houseNumber: number, extra: Rec = {}): Rec => {
  const {postcode, street, city, lat, lng} = PLACE[place]
  return {
    id, targetModule: 'Store', targetId: storeId, field: 'locations', baseValue: JSON.stringify(''),
    proposedValue: JSON.stringify(`${street} ${houseNumber}, ${city}`),
    prepared: JSON.stringify({postcode, houseNumber, street, city, lat, lng}),
    status: 'open', owner, ...extra, ...base,
  }
}

/** A report on ONE shop of a store: a generic `Report` with a `subTargetId`. */
export const branchReport = (id: string, locationId: string, storeId: string, owner: string, reason: 'branch_closed' | 'branch_wrong_address' | 'branch_not_a_shop', extra: Rec = {}): Rec => ({
  id, targetModule: 'Store', targetId: storeId, subTargetId: locationId, reason, status: 'open', owner, ...extra, ...base,
})

/** A chain with six shops (more than the card shows at once). Owned by admin, so nobody who signs in here owns it. */
export const CHAIN = {id: 'store-chain', name: 'Stoffenparadijs'} as const
/** A store owned by `cosplayer` (persona `user`), without shops. */
export const MINE = {id: 'store-mine', name: 'Cosplayer Fabrics'} as const
/** A store with a shop and no website. */
export const LOCAL = {id: 'store-local', name: 'Knutselhoek Maastricht'} as const

export const chainShops = (): Rec[] => [
  shop('loc-utrecht', CHAIN.id, 'utrecht', 12, {label: 'Utrecht Oudegracht'}),
  shop('loc-amsterdam', CHAIN.id, 'amsterdam', 40, {label: 'Amsterdam Centrum'}),
  shop('loc-rotterdam', CHAIN.id, 'rotterdam', 8),
  shop('loc-denhaag', CHAIN.id, 'denHaag', 101, {label: 'Den Haag'}),
  shop('loc-eindhoven', CHAIN.id, 'eindhoven', 3, {houseNumberAddition: '2'}),
  shop('loc-groningen', CHAIN.id, 'groningen', 22, {label: 'Groningen Binnenstad'}),
]

/** Replaces the models the shop specs need. Call before the first `page.goto`. */
export async function seedShops(page: Page, extra: Record<string, Rec[]> = {}) {
  await seed(page, {
    Store: [
      store(CHAIN.id, CHAIN.name, OWNER.admin, 'https://example.com/stoffenparadijs'),
      store(MINE.id, MINE.name, OWNER.user, 'https://example.com/cosplayer-fabrics'),
      store(LOCAL.id, LOCAL.name, OWNER.admin),
    ],
    Location: [...chainShops(), shop('loc-local', LOCAL.id, 'maastricht', 9)],
    Report: [],
    Suggestion: [],
    ...extra,
  })
}

// --- what the person sees ------------------------------------------------------------------------------------------

export const shopsList = (page: Page) => page.getByRole('list', {name: 'Shops'})
export const shopRow = (page: Page, title: string | RegExp): Locator =>
  shopsList(page).getByRole('listitem').filter({has: page.getByRole('heading', {name: title, exact: typeof title === 'string'})})

/** The detail page of a store, loaded in place (no reload, so the mock keeps what was created so far). */
export async function expectShopsLoaded(page: Page, storeName: string) {
  await expect(page.getByRole('heading', {level: 1, name: storeName})).toBeVisible()
  await expect(page.getByRole('heading', {level: 2, name: 'Shops', exact: true})).toBeVisible()
}

/** Fills the address form that is on screen (the suggest/add dialog or the editor section). */
export async function fillAddress(scope: Page | Locator, address: {postcode: string; number: string; addition?: string}) {
  await scope.getByRole('textbox', {name: 'Postcode'}).fill(address.postcode)
  await scope.getByRole('textbox', {name: 'House number'}).fill(address.number)
  if (address.addition) await scope.getByRole('textbox', {name: 'Addition'}).fill(address.addition)
}

export const mockRows = (page: Page, model: string): Promise<Rec[]> =>
  page.evaluate((name) => (window as any).__E2E_MOCK__.getState().data.recordsByModel[name] ?? [], model)
