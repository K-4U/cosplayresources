import {describe, expect, it} from 'vitest'
import {matchesWhereToBuy, WHERE_SHOP, WHERE_WEB} from '@/modules/stores/utils/whereToBuy'

const shop = {id: 'loc'}
const web = {url: 'https://example.com'}
const none = new Set<string>()

describe('where to buy', () => {
  it('lets every store through when nothing is picked', () => {
    expect(matchesWhereToBuy(web, [], none)).toBe(true)
    expect(matchesWhereToBuy({}, [shop], none)).toBe(true)
  })

  it('"physical shop" keeps stores with an open shop, also when they have a website', () => {
    const picked = new Set([WHERE_SHOP])
    expect(matchesWhereToBuy({}, [shop], picked)).toBe(true)
    expect(matchesWhereToBuy(web, [shop], picked)).toBe(true)
    expect(matchesWhereToBuy(web, [], picked)).toBe(false)
    expect(matchesWhereToBuy(web, undefined, picked)).toBe(false)
  })

  it('"webshop only" keeps a website without an open shop', () => {
    const picked = new Set([WHERE_WEB])
    expect(matchesWhereToBuy(web, [], picked)).toBe(true)
    expect(matchesWhereToBuy(web, [shop], picked)).toBe(false)
    expect(matchesWhereToBuy({url: '  '}, [], picked)).toBe(false)
  })

  it('both picked keeps either kind', () => {
    const picked = new Set([WHERE_SHOP, WHERE_WEB])
    expect(matchesWhereToBuy(web, [], picked)).toBe(true)
    expect(matchesWhereToBuy({}, [shop], picked)).toBe(true)
    expect(matchesWhereToBuy({}, [], picked)).toBe(false)
  })

  it('near me asks for a shop on its own', () => {
    expect(matchesWhereToBuy(web, [], none, true)).toBe(false)
    expect(matchesWhereToBuy({}, [shop], none, true)).toBe(true)
  })
})
