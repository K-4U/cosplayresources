import i18n from '@/plugins/i18n'

/**
 * Shared date formatting helpers for relative ("3 days ago") + absolute
 * ("21 Jul 2026, 14:26") display, used anywhere a created/updated/edited
 * timestamp is shown (Tips, Stores, Comments).
 *
 * Dates follow the app language, never the browser's region: Dutch gives `nl-NL`, English gives British
 * (`en-GB`: day first, 24-hour clock). Pass the app language (`'nl'` / `'en'`) or leave it out for the current one.
 */

/** The formatting locale for an app language: Dutch for `nl`, British English for everything else. */
export function dateLocale(appLocale: string = i18n.global.locale.value): string {
  return appLocale.toLowerCase().startsWith('nl') ? 'nl-NL' : 'en-GB'
}

const toDate = (value: string | Date | null | undefined) => {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

/** "21 Jul 2026" (or "21 jul. 2026"); an em dash when there is no date. */
export function formatDate(value: string | Date | null | undefined, appLocale?: string): string {
  const date = toDate(value)
  if (!date) return '—'
  return date.toLocaleDateString(dateLocale(appLocale), {day: '2-digit', month: 'short', year: 'numeric'})
}

/** "21 Jul", for a date under a heading that already gives the year. */
export function formatDayMonth(value: string | Date | null | undefined, appLocale?: string): string {
  const date = toDate(value)
  if (!date) return '—'
  return date.toLocaleDateString(dateLocale(appLocale), {day: 'numeric', month: 'short'})
}

/** "July 2026" ("juli 2026"). */
export function formatMonthYear(value: string | Date | null | undefined, appLocale?: string): string {
  const date = toDate(value)
  if (!date) return '—'
  return date.toLocaleDateString(dateLocale(appLocale), {month: 'long', year: 'numeric'})
}

/** "14:26", always on the 24-hour clock. */
export function formatTime(value: string | Date | null | undefined, appLocale?: string): string {
  const date = toDate(value)
  if (!date) return ''
  return date.toLocaleTimeString(dateLocale(appLocale), {hour: '2-digit', minute: '2-digit', hourCycle: 'h23'})
}

/** "21 Jul 2026, 14:26" (with `seconds`: "21 Jul 2026, 14:26:09"). */
export function formatDateTime(value: string | Date | null | undefined, options: {seconds?: boolean} = {}, appLocale?: string): string {
  const date = toDate(value)
  if (!date) return ''
  return date.toLocaleString(dateLocale(appLocale), {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', ...(options.seconds ? {second: '2-digit'} : {}), hourCycle: 'h23',
  })
}

const MINUTE_MS = 1000 * 60

const RELATIVE_UNITS: {unit: Intl.RelativeTimeFormatUnit; ms: number}[] = [
  {unit: 'year', ms: 1000 * 60 * 60 * 24 * 365},
  {unit: 'month', ms: 1000 * 60 * 60 * 24 * 30},
  {unit: 'week', ms: 1000 * 60 * 60 * 24 * 7},
  {unit: 'day', ms: 1000 * 60 * 60 * 24},
  {unit: 'hour', ms: 1000 * 60 * 60},
  {unit: 'minute', ms: MINUTE_MS},
]

/** Formats an ISO date string as a relative time, e.g. "3 days ago", "in 2 hours", "just now" under a minute ("3d ago" with `style: 'narrow'`). */
export function formatRelativeDate(iso: string | null | undefined, locale?: string, style: Intl.RelativeTimeFormatStyle = 'long'): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''

  const diffMs = date.getTime() - Date.now()
  // Intl's own words for "0 minutes" are "this minute" and, in Dutch, "binnen een minuut" (within a minute): wrong for the past.
  if (Math.abs(diffMs) < MINUTE_MS) return i18n.global.t('common.justNow', {}, {locale: dateLocale(locale) === 'nl-NL' ? 'nl' : 'en'})

  const rtf = new Intl.RelativeTimeFormat(dateLocale(locale), {numeric: 'auto', style})

  for (const {unit, ms} of RELATIVE_UNITS) {
    if (Math.abs(diffMs) >= ms || unit === 'minute') {
      return rtf.format(Math.round(diffMs / ms), unit)
    }
  }
  return rtf.format(0, 'minute')
}

/** Formats an ISO date string as an absolute, locale-friendly date/time. */
export function formatAbsoluteDate(iso: string | null | undefined, locale?: string): string {
  return formatDateTime(iso, {}, locale)
}

/**
 * Returns true if a resource has been meaningfully edited after creation.
 * A small tolerance avoids flagging the initial create-then-immediate-sync
 * timestamp skew some backends produce as a false "edited" positive.
 */
export function wasEdited(createdAt: string | null | undefined, updatedAt: string | null | undefined, toleranceMs = 5000): boolean {
  if (!createdAt || !updatedAt) return false
  const created = new Date(createdAt).getTime()
  const updated = new Date(updatedAt).getTime()
  if (Number.isNaN(created) || Number.isNaN(updated)) return false
  return updated - created > toleranceMs
}
