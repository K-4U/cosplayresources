import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {effectScope, nextTick, ref} from 'vue'
import {describe, expect, it} from 'vitest'
import {PAGE_TITLE_KEYS} from '@/router/pageTitles'
import {pageTitleOverride, usePageTitle} from '@/composables/usePageTitle'
import {documentTitle} from '@/utils/documentTitle'

function locale(code: 'en' | 'nl'): Record<string, unknown> {
  return JSON.parse(readFileSync(resolve(__dirname, `../../src/locales/${code}.json`), 'utf8'))
}

function has(messages: Record<string, unknown>, key: string): boolean {
  let current: unknown = messages
  for (const part of key.split('.')) {
    if (typeof current !== 'object' || current === null || !(part in current)) return false
    current = (current as Record<string, unknown>)[part]
  }
  return typeof current === 'string'
}

describe('documentTitle', () => {
  it('puts the page before the site', () => {
    expect(documentTitle('Stores', 'Cosplay Resources')).toBe('Stores · Cosplay Resources')
  })

  it('is just the site without a page title', () => {
    expect(documentTitle(null, 'Cosplay Resources')).toBe('Cosplay Resources')
    expect(documentTitle('  ', 'Cosplay Resources')).toBe('Cosplay Resources')
  })
})

describe('PAGE_TITLE_KEYS', () => {
  const keys = Object.values(PAGE_TITLE_KEYS).filter((key): key is string => key !== null)

  it.each(['en', 'nl'] as const)('has every title key in the %s locale', (code) => {
    const messages = locale(code)
    expect(keys.filter(key => !has(messages, key))).toEqual([])
  })

  it('gives only the home page no title of its own', () => {
    expect(Object.entries(PAGE_TITLE_KEYS).filter(([, key]) => key === null).map(([name]) => name)).toEqual(['/'])
  })
})

describe('usePageTitle', () => {
  it('shows the name once it is known and releases it when the page goes', async () => {
    const name = ref<string | undefined>(undefined)
    const scope = effectScope()
    scope.run(() => usePageTitle(name))
    expect(pageTitleOverride()).toBeNull()

    name.value = 'Armour basics'
    await nextTick()
    expect(pageTitleOverride()).toBe('Armour basics')

    name.value = undefined
    await nextTick()
    expect(pageTitleOverride()).toBeNull()
  })

  it('does not take back what a newer page set', async () => {
    const older = ref('Old page')
    const newer = ref('New page')
    const first = effectScope()
    const second = effectScope()
    first.run(() => usePageTitle(older))
    second.run(() => usePageTitle(newer))
    expect(pageTitleOverride()).toBe('New page')

    older.value = ''
    await nextTick()
    expect(pageTitleOverride()).toBe('New page')
    second.stop()
    first.stop()
  })
})
