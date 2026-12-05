import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import en from '../../src/locales/en.json'
import nl from '../../src/locales/nl.json'
import {describe, expect, it} from 'vitest'
// @ts-expect-error plain .mjs shared with scripts/generate-notifications.mjs, no type declarations
import {GENERATED_FILE, modulesWithNotifications, renderGeneratedModule} from '../../scripts/notifications.mjs'
import {MODULES} from '@/modules'
import {cleanParams, defineNotifications} from '@/modules/notifications/declarations'
import {allDeclaredTypes, findDeclaration, typeSettingKey} from '@/modules/notifications/registry'
import {isTypeEnabled, NOTIFICATION_SETTINGS} from '@/modules/notifications/settings'
import {NOTIFICATION_DECLARATIONS} from '@/modules/notifications/registry.generated'
import {STORES_MODULE_KEY} from '@/modules/stores/settings'

describe('notification registry', () => {
  it('is not stale: run `npm run generate:notifications`', () => {
    const onDisk = readFileSync(resolve(__dirname, '../..', GENERATED_FILE), 'utf8')
    expect(onDisk).toBe(renderGeneratedModule(modulesWithNotifications()))
  })

  it('has one aggregate entry per module that declares notifications, and every AppModule that declares them is in it', () => {
    const declared = MODULES.filter((module) => 'notifications' in module && module.notifications)
    expect(NOTIFICATION_DECLARATIONS.map((entry) => entry.module).sort()).toEqual(declared.map((module) => module.key).sort())
  })

  it("each declaration's module key is the key of the AppModule that references it", () => {
    for (const module of MODULES) {
      const declaration = 'notifications' in module ? module.notifications : undefined
      if (declaration) expect(declaration.module).toBe(module.key)
    }
    expect(findDeclaration(STORES_MODULE_KEY, 'suggestionDecided')).toBeDefined()
  })

  it('moderation outcomes are always on; staff alerts and engagement can be switched off', () => {
    for (const {declaration} of allDeclaredTypes()) {
      if (declaration.category === 'outcome') expect(declaration.mutable).toBe(false)
      else expect(declaration.mutable).toBe(true)
    }
  })

  it('a staff type fans out (no recipient) and every other type names one', () => {
    for (const {declaration} of allDeclaredTypes()) {
      expect(declaration.audience).toBe(declaration.category === 'staff' ? 'staff' : 'user')
    }
  })

  it('links are routes of the app', () => {
    for (const {declaration} of allDeclaredTypes()) {
      expect(declaration.link({kind: 'store', id: 'abc'}, {commentId: 'c1'})).toMatch(/^\//)
    }
  })

  it('does not know a type that is not declared, nor inherited object keys', () => {
    expect(findDeclaration('Store', 'nope')).toBeUndefined()
    expect(findDeclaration('Nope', 'suggestionDecided')).toBeUndefined()
    expect(findDeclaration('Store', 'constructor')).toBeUndefined()
    expect(findDeclaration(undefined, 'x')).toBeUndefined()
  })
})

describe('settings generated from the declarations', () => {
  it('has a default-on switch per mutable type, none for the always-on ones, and the sound', () => {
    const mutable = allDeclaredTypes().filter(({declaration}) => declaration.mutable)
    expect(mutable.length).toBeGreaterThan(0)
    for (const {module, type} of mutable) expect(NOTIFICATION_SETTINGS[typeSettingKey(module, type)]).toBe(true)
    for (const {module, type, declaration} of allDeclaredTypes()) {
      if (!declaration.mutable) expect(typeSettingKey(module, type) in NOTIFICATION_SETTINGS).toBe(false)
    }
    expect(NOTIFICATION_SETTINGS.soundEnabled).toBe(true)
  })

  it('only an explicit false mutes a mutable type', () => {
    const key = typeSettingKey('Store', 'suggestionFiled')
    expect(isTypeEnabled({[key]: false}, 'Store', 'suggestionFiled', true)).toBe(false)
    expect(isTypeEnabled({[key]: true}, 'Store', 'suggestionFiled', true)).toBe(true)
    expect(isTypeEnabled(undefined, 'Store', 'suggestionFiled', true)).toBe(true)
    expect(isTypeEnabled({[key]: false}, 'Store', 'suggestionFiled', false)).toBe(true)
  })
})

describe('cleanParams', () => {
  const declaration = defineNotifications({
    module: 'X',
    types: {t: {category: 'outcome', audience: 'user', mutable: false, params: {a: 'string', n: 'number?', b: 'boolean'}, link: () => '/'}},
  }).types.t

  it('keeps declared params of the right kind, drops the rest', () => {
    expect(cleanParams(declaration, {a: 'x', b: true, extra: 1})).toEqual({a: 'x', b: true})
    expect(cleanParams(declaration, {a: 'x', b: false, n: 3})).toEqual({a: 'x', b: false, n: 3})
  })

  it('refuses a missing or mistyped param', () => {
    expect(cleanParams(declaration, {b: true})).toBeNull()
    expect(cleanParams(declaration, {a: 1, b: true})).toBeNull()
    expect(cleanParams(declaration, {a: 'x', b: true, n: 'no'})).toBeNull()
    expect(cleanParams(declaration, null)).toBeNull()
  })
})

describe('notification texts', () => {
  const texts = {en, nl} as unknown as Record<string, { notifications: { types: Record<string, Record<string, Record<string, string>>> } }>

  for (const language of ['en', 'nl']) {
    it(`${language}: every declared type has its sentence, and a switch label when it can be switched off`, () => {
      const missing: string[] = []
      for (const {module, type, declaration} of allDeclaredTypes()) {
        const entry = texts[language].notifications.types[module]?.[type]
        if (!entry?.text) missing.push(`notifications.types.${module}.${type}.text`)
        if (declaration.mutable && !entry?.setting) missing.push(`notifications.types.${module}.${type}.setting`)
      }
      expect(missing, `add these to src/locales/${language}.json`).toEqual([])
    })
  }
})
