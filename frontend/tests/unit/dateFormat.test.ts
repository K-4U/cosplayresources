import {describe, expect, it, vi} from 'vitest'

// The helper reads the current app language from the i18n plugin; the tests pass it explicitly or stub it.
vi.mock('@/plugins/i18n', () => ({default: {global: {locale: {value: 'nl'}}}}))

import {dateLocale, formatAbsoluteDate, formatDate, formatDateTime, formatRelativeDate, formatTime} from '@/utils/dateFormat'

// 21 July 2026, 14:26:09 UTC; the tests use a fixed zone through the TZ of the runner, so only the pieces that do not
// depend on it are asserted exactly (the clock is checked in 24-hour form by shape).
const ISO = '2026-07-21T14:26:09.000Z'

describe('date formatting follows the app language, not the browser region', () => {
  it('Dutch gives nl-NL, everything else British English', () => {
    expect(dateLocale('nl')).toBe('nl-NL')
    expect(dateLocale('nl-BE')).toBe('nl-NL')
    expect(dateLocale('en')).toBe('en-GB')
    expect(dateLocale('de')).toBe('en-GB')
  })

  it('with no language given it uses the current app language', () => {
    expect(dateLocale()).toBe('nl-NL')
  })

  it('dates are day first, in the app language', () => {
    expect(formatDate(ISO, 'en')).toMatch(/^21 Jul 2026$/)
    expect(formatDate(ISO, 'nl')).toMatch(/^21 jul\.? 2026$/)
  })

  it('the clock is always 24-hour: never AM/PM, in either language', () => {
    for (const lang of ['en', 'nl']) {
      expect(formatTime(ISO, lang)).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/)
      expect(formatDateTime(ISO, {}, lang)).not.toMatch(/AM|PM/i)
      expect(formatAbsoluteDate(ISO, lang)).not.toMatch(/AM|PM/i)
    }
  })

  it('seconds are only added on request', () => {
    expect(formatDateTime(ISO, {seconds: true}, 'en')).toMatch(/\d{2}:\d{2}:\d{2}/)
    expect(formatDateTime(ISO, {}, 'en')).not.toMatch(/\d{2}:\d{2}:\d{2}/)
  })

  it('missing or invalid values never throw: an em dash for a date, empty for the rest', () => {
    expect(formatDate(null)).toBe('—')
    expect(formatDate('not a date')).toBe('—')
    expect(formatTime(undefined)).toBe('')
    expect(formatDateTime('')).toBe('')
    expect(formatRelativeDate(null)).toBe('')
  })

  it('relative dates speak the app language', () => {
    const threeDaysAgo = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString()
    expect(formatRelativeDate(threeDaysAgo, 'en')).toMatch(/3 days ago/)
    expect(formatRelativeDate(threeDaysAgo, 'nl')).toMatch(/3 dagen geleden/)
  })
})
