import {describe, expect, it} from 'vitest'
import {settingsCardsFor, splitIntoColumns, visibleSettingsEntries} from '../../src/modules/settingsEntries'
import type {AppModule} from '../../src/modules/types'

const A = {name: 'A'}
const B = {name: 'B'}
const C = {name: 'C'}

function moduleWith(overrides: Partial<AppModule> & {key: string}): AppModule {
  return {slug: overrides.key.toLowerCase(), enabled: () => true, ...overrides}
}

/** A user who may read Tip, create Tip, and nothing else. */
const can = (action: string, subject: string) => subject === 'Tip' && (action === 'read' || action === 'create')

describe('visibleSettingsEntries', () => {
  it('defaults to read on the module key', () => {
    const tip = moduleWith({key: 'Tip', settingsComponents: [{component: A}]})
    const featured = moduleWith({key: 'Featured', settingsComponents: [{component: A}]})
    expect(visibleSettingsEntries(tip, can)).toHaveLength(1)
    expect(visibleSettingsEntries(featured, can)).toHaveLength(0)
  })

  it('filters each entry by its own ability', () => {
    const tip = moduleWith({
      key: 'Tip',
      settingsComponents: [
        {component: A},
        {component: B, ability: {action: 'create'}},
        {component: C, ability: {action: 'delete'}},
      ],
    })
    expect(visibleSettingsEntries(tip, can).map(e => e.component)).toEqual([A, B])
  })

  it('checks an explicit subject instead of the module key', () => {
    const store = moduleWith({key: 'Store', settingsComponents: [{component: A, ability: {action: 'read', subject: 'Tip'}}]})
    expect(visibleSettingsEntries(store, can)).toHaveLength(1)
  })

  it('returns nothing for a module without settings', () => {
    expect(visibleSettingsEntries(moduleWith({key: 'Tip'}), can)).toEqual([])
  })
})

describe('settingsCardsFor', () => {
  it('hides modules with no visible entry and disabled modules', () => {
    const cards = settingsCardsFor([
      moduleWith({key: 'Tip', settingsComponents: [{component: A}]}),
      moduleWith({key: 'Featured', settingsComponents: [{component: A}]}),
      moduleWith({key: 'Tip', slug: 'off', enabled: () => false, settingsComponents: [{component: A}]}),
      moduleWith({key: 'Tip', slug: 'none'}),
    ], can)
    expect(cards.map(card => card.module.slug)).toEqual(['tip'])
  })

  it('orders cards by settingsOrder, keeping module order for ties', () => {
    const cards = settingsCardsFor([
      moduleWith({key: 'Tip', slug: 'tips', settingsComponents: [{component: A}]}),
      moduleWith({key: 'Tip', slug: 'users', settingsOrder: 0, settingsComponents: [{component: A}]}),
      moduleWith({key: 'Tip', slug: 'stores', settingsComponents: [{component: A}]}),
    ], can)
    expect(cards.map(card => card.module.slug)).toEqual(['users', 'tips', 'stores'])
  })
})

describe('splitIntoColumns', () => {
  const card = (slug: string, entries: number) => ({
    module: moduleWith({key: 'Tip', slug}),
    entries: Array.from({length: entries}, () => ({component: A})),
  })

  it('cuts where the columns are closest in height and keeps the order', () => {
    const [left, right] = splitIntoColumns([card('users', 5), card('tips', 2), card('stores', 1)])
    expect(left.map(c => c.module.slug)).toEqual(['users'])
    expect(right.map(c => c.module.slug)).toEqual(['tips', 'stores'])
  })

  it('balances equal cards', () => {
    const [left, right] = splitIntoColumns([card('a', 1), card('b', 1), card('c', 1), card('d', 1)])
    expect(left).toHaveLength(2)
    expect(right).toHaveLength(2)
  })

  it('handles zero and one card', () => {
    expect(splitIntoColumns([])).toEqual([[], []])
    const [left, right] = splitIntoColumns([card('a', 1)])
    expect(left).toHaveLength(1)
    expect(right).toHaveLength(0)
  })
})
