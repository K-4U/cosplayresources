import {describe, expect, it} from 'vitest'
import {
  MODULE_SETTINGS_CACHE_KEY,
  parseSettingsValues,
  readCachedSettings,
  readSettingsCache,
  writeSettingsCache,
} from '../../src/utils/moduleSettings'

function fakeStorage(initial?: string) {
  const data = new Map<string, string>()
  if (initial !== undefined) data.set(MODULE_SETTINGS_CACHE_KEY, initial)
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  }
}

describe('parseSettingsValues', () => {
  it('parses an AWSJSON string', () => {
    expect(parseSettingsValues('{"viewMode":"list"}')).toEqual({viewMode: 'list'})
  })

  it('passes an already-parsed object through', () => {
    expect(parseSettingsValues({sortBy: 'default'})).toEqual({sortBy: 'default'})
  })

  it.each([null, undefined, '', 'not json', '[1,2]', '"text"', 42, []])('gives {} for %j', (value) => {
    expect(parseSettingsValues(value)).toEqual({})
  })
})

describe('settings cache', () => {
  it('round-trips through storage', () => {
    const storage = fakeStorage()
    writeSettingsCache({User: {language: 'nl'}, Tip: {viewMode: 'list'}}, storage)
    expect(readSettingsCache(storage)).toEqual({User: {language: 'nl'}, Tip: {viewMode: 'list'}})
  })

  it('treats a missing, corrupt or wrongly shaped cache as empty', () => {
    expect(readSettingsCache(fakeStorage())).toEqual({})
    expect(readSettingsCache(fakeStorage('{nope'))).toEqual({})
    expect(readSettingsCache(fakeStorage('[1]'))).toEqual({})
  })

  it('drops module entries that are not objects', () => {
    expect(readSettingsCache(fakeStorage('{"User":{"language":"nl"},"Tip":"oops","Store":null}'))).toEqual({
      User: {language: 'nl'},
    })
  })

  it('does not throw without storage', () => {
    expect(readSettingsCache(null)).toEqual({})
    expect(() => writeSettingsCache({User: {}}, null)).not.toThrow()
  })
})

describe('readCachedSettings', () => {
  const defaults = {defaultPage: 'home', language: 'en'}

  it('merges cached values over the defaults', () => {
    const storage = fakeStorage('{"User":{"defaultPage":"tips"}}')
    expect(readCachedSettings('User', defaults, storage)).toEqual({defaultPage: 'tips', language: 'en'})
  })

  it('ignores unknown keys and null values', () => {
    const storage = fakeStorage('{"User":{"defaultPage":null,"removedSetting":true}}')
    expect(readCachedSettings('User', defaults, storage)).toEqual(defaults)
  })

  it('returns the defaults for a module with no cached values', () => {
    expect(readCachedSettings('Tip', defaults, fakeStorage('{"User":{}}'))).toEqual(defaults)
  })
})
