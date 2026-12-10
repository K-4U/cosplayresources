import {describe, expect, it} from 'vitest'
import {settingsTabsFor, visibleSettingsEntries} from '@/modules/settingsEntries'
import {MODULES} from '@/modules'
import type {AppModule} from '@/modules/types'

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
    const tip = moduleWith({key: 'Tip'})
    const featured = moduleWith({key: 'Featured'})
    expect(visibleSettingsEntries(tip, [{component: A}], can)).toHaveLength(1)
    expect(visibleSettingsEntries(featured, [{component: A}], can)).toHaveLength(0)
  })

  it('filters each entry by its own ability', () => {
    const entries = [{component: A}, {component: B, ability: {action: 'create' as const}}, {component: C, ability: {action: 'delete' as const}}]
    expect(visibleSettingsEntries(moduleWith({key: 'Tip'}), entries, can).map(e => e.component)).toEqual([A, B])
  })

  it('checks an explicit subject instead of the module key', () => {
    const entries = [{component: A, ability: {action: 'read' as const, subject: 'Tip'}}]
    expect(visibleSettingsEntries(moduleWith({key: 'Store'}), entries, can)).toHaveLength(1)
  })

  it('returns nothing without entries', () => {
    expect(visibleSettingsEntries(moduleWith({key: 'Tip'}), undefined, can)).toEqual([])
  })
})

describe('settingsTabsFor', () => {
  it('hides tabs with no visible entry and disabled modules', () => {
    const tabs = settingsTabsFor([
      moduleWith({key: 'Tip', settingsTabs: [{entries: [{component: A}]}]}),
      moduleWith({key: 'Featured', settingsTabs: [{entries: [{component: A}]}]}),
      moduleWith({key: 'Tip', slug: 'off', enabled: () => false, settingsTabs: [{entries: [{component: A}]}]}),
    ], can)
    expect(tabs.map(tab => tab.module.slug)).toEqual(['tip'])
  })

  it('fills slug, title and icon from the module and orders by `order`, keeping module order for ties', () => {
    const tabs = settingsTabsFor([
      moduleWith({key: 'Tip', slug: 'tips', i18nKey: 'common.tips', icon: 'mdi:a', settingsTabs: [{entries: [{component: A}]}]}),
      moduleWith({key: 'Tip', slug: 'users', settingsTabs: [{slug: 'security', titleKey: 'x', order: 1, panel: B}, {slug: 'general', titleKey: 'y', order: 0, entries: [{component: A}]}]}),
      moduleWith({key: 'Tip', slug: 'stores', settingsTabs: [{entries: [{component: A}]}]}),
    ], can)
    expect(tabs.map(tab => tab.slug)).toEqual(['general', 'security', 'tips', 'stores'])
    expect(tabs[2]).toMatchObject({titleKey: 'common.tips', icon: 'mdi:a'})
  })

  it('shows a panel tab without checking abilities', () => {
    const tabs = settingsTabsFor([moduleWith({key: 'Nope', settingsTabs: [{panel: A}]})], () => false)
    expect(tabs).toHaveLength(1)
  })
})

describe('the real modules', () => {
  it('give every tab its own URL segment', () => {
    const slugs = (MODULES as readonly AppModule[]).flatMap(module => (module.settingsTabs ?? []).map(tab => tab.slug ?? module.slug))
    expect(new Set(slugs).size).toBe(slugs.length)
  })
})
