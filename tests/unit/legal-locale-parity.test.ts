import {describe, expect, it} from 'vitest'
import en from '../../src/locales/legal.en.json'
import nl from '../../src/locales/legal.nl.json'
import {parseLegalText} from '../../src/utils/legalText'

/**
 * The legal pages are data (`legal.<page>.sections[]...`), so a missing Dutch sentence, a section in a different order or
 * a table row with a different number of cells would silently show English or break the layout. Array positions are part
 * of the key, so these tests also catch a list that is shorter in one language.
 */
function flatten(node: unknown, prefix = ''): Record<string, string> {
  if (typeof node !== 'object' || node === null) return {[prefix]: String(node)}
  return Object.entries(node).reduce<Record<string, string>>(
    (all, [key, value]) => ({...all, ...flatten(value, prefix ? `${prefix}.${key}` : key)}),
    {},
  )
}

const english = flatten(en)
const dutch = flatten(nl)

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)}/g)].map(match => match[1]).sort()
const linkTargets = (text: string) => [...text.matchAll(/\]\(([^)\s]+)\)/g)].map(match => match[1]).sort()

describe('legal locale parity (legal.en.json vs legal.nl.json)', () => {
  it('every English key has a Dutch translation', () => {
    const missing = Object.keys(english).filter(key => !(key in dutch))
    expect(missing, 'add these to src/locales/legal.nl.json').toEqual([])
  })

  it('there are no Dutch keys that English lacks (stale or misspelled)', () => {
    const extra = Object.keys(dutch).filter(key => !(key in english))
    expect(extra, 'remove these from src/locales/legal.nl.json or add them to legal.en.json').toEqual([])
  })

  it('both languages use the same {placeholders} in every message', () => {
    const mismatched = Object.keys(english)
      .filter(key => key in dutch && placeholders(english[key]!).join() !== placeholders(dutch[key]!).join())
    expect(mismatched, 'a placeholder was lost or renamed in translation').toEqual([])
  })

  it('both languages link to the same targets in every message', () => {
    const mismatched = Object.keys(english)
      .filter(key => key in dutch && linkTargets(english[key]!).join() !== linkTargets(dutch[key]!).join())
    expect(mismatched, 'a [label](target) link was lost or changed in translation').toEqual([])
  })

  it('no message is empty', () => {
    expect(Object.keys(english).filter(key => english[key]!.trim() === '')).toEqual([])
    expect(Object.keys(dutch).filter(key => dutch[key]!.trim() === '')).toEqual([])
  })

  it('page titles are valid short titles in both languages', () => {
    const titles = Object.keys(english).filter(key => /^[a-z]+\.title$/.test(key) && !key.startsWith('common'))
    expect(titles).toHaveLength(4)
    for (const key of titles) {
      for (const text of [english[key]!, dutch[key]!]) {
        const words = text.trim().split(/\s+/)
        const allowed = words.length <= 2 || (words.length === 3 && words[1] === '&')
        expect(allowed, `${key}: "${text}" is too long for PageTitle`).toBe(true)
      }
    }
  })

  it('every table row has one cell per column', () => {
    for (const [name, locale] of [['en', en], ['nl', nl]] as const) {
      for (const doc of Object.values(locale)) {
        const sections = (doc as { sections?: { table?: { columns: string[]; rows: string[][] } }[] }).sections ?? []
        for (const {table} of sections) {
          if (!table) continue
          for (const row of table.rows) {
            expect(row, `${name}: "${row[0]}"`).toHaveLength(table.columns.length)
          }
        }
      }
    }
  })

  it('messages avoid characters that vue-i18n treats as syntax', () => {
    const offending = [...Object.entries(english), ...Object.entries(dutch)]
      .filter(([, text]) => /[@|]/.test(text) || /\{(?!\w+})/.test(text))
    expect(offending).toEqual([])
  })
})

describe('parseLegalText', () => {
  it('turns [label](target) and the contact email into links', () => {
    expect(parseLegalText('See [Privacy](/privacy) or mail info@cosplayresources.nl today')).toEqual([
      {kind: 'text', text: 'See '},
      {kind: 'link', text: 'Privacy', href: '/privacy'},
      {kind: 'text', text: ' or mail '},
      {kind: 'link', text: 'info@cosplayresources.nl', href: 'mailto:info@cosplayresources.nl'},
      {kind: 'text', text: ' today'},
    ])
  })

  it('leaves plain text alone', () => {
    expect(parseLegalText('Nothing to link')).toEqual([{kind: 'text', text: 'Nothing to link'}])
  })
})
