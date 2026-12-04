import {describe, expect, it} from 'vitest'
import en from '../../src/locales/en.json'
import nl from '../../src/locales/nl.json'

/**
 * vue-i18n falls back to the other language for a key that is missing in one, so a gap never fails: people just see text
 * in the wrong language (this is how the comment delete dialog once showed in English). These tests make a gap fail instead.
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

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort()

describe('locale parity (en.json vs nl.json)', () => {
  it('every English key has a Dutch translation', () => {
    const missing = Object.keys(english).filter(key => !(key in dutch))
    expect(missing, 'add these to src/locales/nl.json').toEqual([])
  })

  it('there are no Dutch keys that English lacks (stale or misspelled)', () => {
    const extra = Object.keys(dutch).filter(key => !(key in english))
    expect(extra, 'remove these from src/locales/nl.json or add them to en.json').toEqual([])
  })

  it('both languages use the same {placeholders} in every message', () => {
    const mismatched = Object.keys(english)
      .filter(key => key in dutch && placeholders(english[key]!).join() !== placeholders(dutch[key]!).join())
    expect(mismatched, 'a placeholder was lost or renamed in translation').toEqual([])
  })

  it('no Dutch message is empty', () => {
    expect(Object.keys(dutch).filter(key => dutch[key]!.trim() === '')).toEqual([])
  })
})
