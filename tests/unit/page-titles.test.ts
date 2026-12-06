import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {effectScope, nextTick, ref} from 'vue'
import {describe, expect, it} from 'vitest'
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

const pages = import.meta.glob<string>(
  ['/src/views/**/*.vue', '/src/modules/*/views/**/*.vue', '/src/modules/*/admin/**/*.vue'],
  {query: '?raw', import: 'default', eager: true},
)

/** `titleKey` of each page's `definePage` (`undefined`: the page sets none). */
const titleKeys = Object.entries(pages).map(([file, source]) => {
  const match = source.match(/definePage\([\s\S]*?titleKey:\s*(null|'([^']+)')/)
  return {file, key: match ? (match[2] ?? null) : undefined}
})

describe('page titleKey', () => {
  it('is set by every page', () => {
    expect(titleKeys.filter(({key}) => key === undefined).map(({file}) => file)).toEqual([])
  })

  it.each(['en', 'nl'] as const)('has every title key in the %s locale', (code) => {
    const messages = locale(code)
    const missing = titleKeys.filter(({key}) => typeof key === 'string' && !has(messages, key))
    expect(missing).toEqual([])
  })

  it('gives only the home page no title of its own', () => {
    expect(titleKeys.filter(({key}) => key === null).map(({file}) => file)).toEqual(['/src/views/index.vue'])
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
