import {describe, expect, it} from 'vitest'
import {closedStoresHidden, isClosedStore, withoutHiddenClosed} from '@/modules/stores/utils/storeClosed'

const none = new Set<string>()

describe('closed stores in the stores list', () => {
  it('knows a closed store by closedAt', () => {
    expect(isClosedStore({closedAt: '2026-12-04T10:00:00.000Z'})).toBe(true)
    expect(isClosedStore({closedAt: null})).toBe(false)
    expect(isClosedStore({})).toBe(false)
  })

  it('hides closed stores by default', () => {
    expect(closedStoresHidden({showClosed: false, quick: none})).toBe(true)
    expect(closedStoresHidden({showClosed: false, quick: new Set(['unrelated'])})).toBe(true)
  })

  it('shows them when the toggle is on', () => {
    expect(closedStoresHidden({showClosed: true, quick: none})).toBe(false)
  })

  it('always shows them in My stores and in favourites', () => {
    expect(closedStoresHidden({showClosed: false, quick: new Set(['mine'])})).toBe(false)
    expect(closedStoresHidden({showClosed: false, quick: new Set(['favourites'])})).toBe(false)
    expect(closedStoresHidden({showClosed: false, quick: new Set(['favourites', 'mine'])})).toBe(false)
  })

  it('drops the closed stores only while they are hidden', () => {
    const stores = [{id: 'a', closedAt: null}, {id: 'b', closedAt: '2026-12-04T10:00:00.000Z'}, {id: 'c'}]
    expect(withoutHiddenClosed(stores, true).map(store => store.id)).toEqual(['a', 'c'])
    expect(withoutHiddenClosed(stores, false).map(store => store.id)).toEqual(['a', 'b', 'c'])
  })
})
