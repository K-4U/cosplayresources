import {describe, expect, it} from 'vitest'
import {DEFAULT_APP_LANGUAGE, normalizeLanguage, USERS_SETTINGS} from '@/modules/users/settings'

describe('the app speaks Dutch unless told otherwise', () => {
  it('Dutch is the default language, also in the preferences defaults', () => {
    expect(DEFAULT_APP_LANGUAGE).toBe('nl')
    expect(USERS_SETTINGS.language).toBe('nl')
  })

  it('a stored English preference still wins', () => {
    expect(normalizeLanguage('en')).toBe('en')
    expect(normalizeLanguage('nl')).toBe('nl')
  })

  it('anything unexpected (user-editable JSON) falls back to Dutch', () => {
    for (const value of [undefined, null, '', 'de', 'EN', 42, {}]) expect(normalizeLanguage(value)).toBe('nl')
  })
})
