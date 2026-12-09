import {describe, expect, it, vi} from 'vitest'
import type {DraftDeps} from '@/drafts/types'
import {StoreDraft} from '@/modules/stores/drafts/StoreDraft'
import {PC4_CENTROIDS} from '@/modules/stores/data/pc4Centroids.generated'
import {formatKm, haversineKm, nearestBranch} from '@/modules/stores/utils/geo'
import {byCity, cityLine, locationTitle, mapsUrl, streetLine} from '@/modules/stores/utils/location'
import {formatPostcode, normalisePostcode, pc4Of} from '@/modules/stores/utils/postcode'

vi.mock('@/plugins/sentry', () => ({captureHandledError: vi.fn(), trackEvent: vi.fn()}))

describe('postcodes', () => {
  it('normalises a full Dutch postcode', () => {
    expect(normalisePostcode('3511 ab')).toBe('3511AB')
    expect(normalisePostcode(' 3511AB ')).toBe('3511AB')
  })

  it('refuses what is not a Dutch postcode', () => {
    for (const bad of ['', '0123 AB', '3511', '3511 A', '35111 AB', 'ABCD 12']) expect(normalisePostcode(bad)).toBeNull()
  })

  it('takes the four digits of a half-typed postcode', () => {
    expect(pc4Of('3511')).toBe('3511')
    expect(pc4Of('3511 a')).toBe('3511')
    expect(pc4Of('351')).toBeNull()
  })

  it('writes a postcode with its space', () => {
    expect(formatPostcode('3511AB')).toBe('3511 AB')
  })
})

describe('the bundled postcode-area table', () => {
  it('covers the Dutch postcode areas', () => {
    expect(Object.keys(PC4_CENTROIDS).length).toBeGreaterThan(3500)
  })

  it('puts every area inside the Netherlands', () => {
    for (const [pc4, [lat, lng]] of Object.entries(PC4_CENTROIDS)) {
      expect(lat, pc4).toBeGreaterThan(50.7)
      expect(lat, pc4).toBeLessThan(53.7)
      expect(lng, pc4).toBeGreaterThan(3.2)
      expect(lng, pc4).toBeLessThan(7.3)
    }
  })

  it('puts Utrecht where Utrecht is', () => {
    const [lat, lng] = PC4_CENTROIDS['3511']!
    expect(haversineKm({lat, lng}, {lat: 52.0907, lng: 5.1214})).toBeLessThan(3)
  })
})

describe('distance', () => {
  const utrecht = {lat: 52.0907, lng: 5.1214}
  const amsterdam = {lat: 52.3676, lng: 4.9041}

  it('measures Utrecht to Amsterdam as about 35 km', () => {
    expect(haversineKm(utrecht, amsterdam)).toBeGreaterThan(30)
    expect(haversineKm(utrecht, amsterdam)).toBeLessThan(40)
    expect(haversineKm(utrecht, utrecht)).toBe(0)
  })

  it('finds the nearest branch, and none when there are none', () => {
    const branches = [{...amsterdam, city: 'Amsterdam'}, {lat: 51.9225, lng: 4.4792, city: 'Rotterdam'}]
    expect(nearestBranch(utrecht, branches)?.branch.city).toBe('Amsterdam')
    expect(nearestBranch(utrecht, [])).toBeNull()
  })

  it('rounds a distance so it never promises precision', () => {
    expect(formatKm(0.4)).toEqual({under1: true, value: 0})
    expect(formatKm(8.4)).toEqual({under1: false, value: 8})
    expect(formatKm(23.2)).toEqual({under1: false, value: 25})
  })
})

describe('address lines', () => {
  const shop = {postcode: '3511AB', houseNumber: 12, houseLetter: 'A', houseNumberAddition: '2', street: 'Oudegracht', city: 'Utrecht', label: null}

  it('writes street, city and title', () => {
    expect(streetLine(shop)).toBe('Oudegracht 12A-2')
    expect(cityLine(shop)).toBe('3511 AB Utrecht')
    expect(locationTitle(shop)).toBe('Utrecht')
    expect(locationTitle({...shop, label: ' Utrecht Oudegracht '})).toBe('Utrecht Oudegracht')
  })

  it('links to Google Maps as a plain search link', () => {
    const url = new URL(mapsUrl(shop))
    expect(url.origin + url.pathname).toBe('https://www.google.com/maps/search/')
    expect(url.searchParams.get('query')).toBe('Oudegracht 12A-2, 3511 AB Utrecht')
  })

  it('sorts by city, then street, then number', () => {
    const rows = [
      {...shop, city: 'Zwolle'}, {...shop, city: 'Amsterdam', street: 'Z', houseNumber: 1}, {...shop, city: 'Amsterdam', street: 'A', houseNumber: 9},
    ]
    expect(byCity(rows).map(row => `${row.city}/${row.street}`)).toEqual(['Amsterdam/A', 'Amsterdam/Z', 'Zwolle/Oudegracht'])
  })
})

describe('what publishing a store needs', () => {
  const deps = {client: {models: {}}, t: (key: string) => key, currentUserId: () => 'u1', removeFiles: async () => {}} as unknown as DraftDeps
  const base = {name: 'Shop', tagIds: ['t1'], paymentMethods: ['ideal']}

  it('wants a website or at least one shop', () => {
    const draft = new StoreDraft(deps)
    expect(draft.publishSchema()?.safeParse({...base, url: ''}).success).toBe(false)
    expect(draft.publishSchema()?.safeParse({...base, url: 'https://example.com'}).success).toBe(true)
    draft.approvedLocationCount.value = 1
    expect(draft.publishSchema()?.safeParse({...base, url: ''}).success).toBe(true)
  })

  it('reports the missing website under the url field', () => {
    const draft = new StoreDraft(deps)
    const errors = draft.validate({...base, url: '', description: '', faviconUrl: '', priceRange: null, shippingTime: null, shipFrom: [], customerServiceLanguages: []})
    expect(errors.url).toBe('stores.validation.urlOrLocation')
  })
})
