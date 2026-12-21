import {describe, expect, it} from 'vitest'
import {createI18n} from 'vue-i18n'
import en from '@/locales/en.json'
import legalEn from '@/locales/legal.en.json'
import legalNl from '@/locales/legal.nl.json'
import nl from '@/locales/nl.json'

/**
 * vue-i18n compiles a message when it is first read, and throws on broken syntax: a bare `@` (write `{'@'}`), an unclosed
 * `{`. One e-mail placeholder like that once stopped Sentry from starting at all.
 */
function flatten(node: unknown, prefix = ''): [string, string][] {
  if (typeof node !== 'object' || node === null) return [[prefix, String(node)]]
  return Object.entries(node).flatMap(([key, value]) => flatten(value, prefix ? `${prefix}.${key}` : key))
}

function brokenMessages(messages: unknown): string[] {
  return flatten(messages).filter(([, text]) => {
    const {t} = createI18n({legacy: false, locale: 'x', missingWarn: false, fallbackWarn: false, messages: {x: {message: text}}}).global
    try {
      t('message')
      return false
    } catch {
      return true
    }
  }).map(([key]) => key)
}

describe('every locale message compiles', () => {
  it.each([['en', en], ['nl', nl], ['legal.en', legalEn], ['legal.nl', legalNl]])('%s.json', (_name, messages) => {
    expect(brokenMessages(messages), 'broken vue-i18n syntax').toEqual([])
  })

  it('catches a bare @', () => {
    expect(brokenMessages({email: 'me@example.com', fine: "me{'@'}example.com"})).toEqual(['email'])
  })
})
