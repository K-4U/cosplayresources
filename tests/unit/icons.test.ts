import {describe, expect, it} from 'vitest'
// @ts-expect-error plain .mjs shared with scripts/generate-icons.mjs, no type declarations
import {ICON_SETS, buildIconSets, collectUsedIcons} from '../../scripts/icons.mjs'
import iconSets from '../../src/plugins/icons.generated'

// The app draws icons with @iconify/vue's offline component, so an icon that is not in icons.generated.ts renders
// blank. Fix a failure here with `npm run generate:icons`.
const {icons, dynamic} = collectUsedIcons() as {icons: Record<string, string[]>; dynamic: string[]}

describe('icons', () => {
  it('finds the icons the app uses', () => {
    expect(icons.mdi.length).toBeGreaterThan(100)
    for (const set of ICON_SETS as string[]) expect(icons[set].length, `no ${set}: icon found`).toBeGreaterThan(0)
  })

  it('never builds an icon name at runtime (a scan could not find it); use a lookup table of full names', () => {
    expect(dynamic).toEqual([])
  })

  it('has every used icon in the generated module', () => {
    const bundled = new Map(iconSets.map((set) => [set.prefix, new Set(Object.keys(set.icons))]))
    const missing = Object.entries(icons).flatMap(([set, names]) =>
      names.filter((name) => !bundled.get(set)?.has(name)).map((name) => `${set}:${name}`),
    )
    expect(missing, 'run `npm run generate:icons`').toEqual([])
  })

  it('has no icon that is not used (the module is not stale)', () => {
    const {sets, missing} = buildIconSets(icons) as {sets: unknown[]; missing: string[]}
    expect(missing, 'icon name that does not exist in its @iconify-json set').toEqual([])
    expect(iconSets, 'run `npm run generate:icons`').toEqual(sets)
  })
})
